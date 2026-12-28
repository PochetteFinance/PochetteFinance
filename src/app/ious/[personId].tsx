import React, { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import {
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  Share2,
  Trash2,
  Wallet,
} from 'lucide-react-native';
import { Text } from '@/components/Typography';
import {
  ResponsiveHeader,
  useDesktopContentStyle,
} from '@/components/web/DesktopPage';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  ConfirmDialog,
  CurrencyPickerDialog,
  EmptyState,
  InputField,
} from '@/components/ui';
import { getElevation, RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { IouItem } from '@/types/domain';
import {
  computePersonSummaries,
  formatPersonShareSummary,
  getInitials,
  isIouOpen,
} from '@/services/ious/engine';
import { formatShortDate } from '@/utils/date';
import {
  convertMinorAmount,
  formatMoney,
  minorToMajorNumber,
  parseAmountToMinor,
  resolveExchangeRate,
} from '@/utils/money';
import { haptics } from '@/utils/haptics';
import { showAlert } from '@/utils/alert';
import { safeGoBack } from '@/hooks/useResponsive';

export default function IouPersonDetailScreen() {
  const { personId } = useLocalSearchParams<{ personId: string }>();
  const { colors, isDark } = useTheme();
  const desktopStyle = useDesktopContentStyle();

  const accounts = useFinanceStore((s) => s.accounts);
  const transactions = useFinanceStore((s) => s.transactions);
  const settings = useFinanceStore((s) => s.settings);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const iouPeople = useFinanceStore((s) => s.iouPeople);
  const iouItems = useFinanceStore((s) => s.iouItems);
  const iouSettlements = useFinanceStore((s) => s.iouSettlements);
  const settleIouItem = useFinanceStore((s) => s.settleIouItem);
  const offsetPersonIous = useFinanceStore((s) => s.offsetPersonIous);
  const writeOffIouItem = useFinanceStore((s) => s.writeOffIouItem);
  const deleteIouPerson = useFinanceStore((s) => s.deleteIouPerson);
  const showToast = useFinanceStore((s) => s.showToast);

  const person = useMemo(
    () => iouPeople.find((p) => p.id === personId && !p.deletedAt) ?? null,
    [iouPeople, personId],
  );

  const personItems = useMemo(
    () =>
      iouItems
        .filter((i) => i.personId === personId && !i.deletedAt)
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
    [iouItems, personId],
  );

  const summary = useMemo(() => {
    if (!person) return null;
    return computePersonSummaries([person], personItems)[0] ?? null;
  }, [person, personItems]);

  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.deletedAt && !a.isArchived),
    [accounts],
  );

  // Settle Sheet state
  const [settlingItem, setSettlingItem] = useState<IouItem | null>(null);
  const [payCurrency, setPayCurrency] = useState(settings.baseCurrency);
  const [payAmountInput, setPayAmountInput] = useState('');
  const [rateInput, setRateInput] = useState('');
  const [walletId, setWalletId] = useState<string | null>(null);
  const [settleNote, setSettleNote] = useState('');
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // ConfirmDialog states (replaces ugly browser window.confirm)
  const [writeOffTarget, setWriteOffTarget] = useState<IouItem | null>(null);
  const [offsetCurrencyTarget, setOffsetCurrencyTarget] = useState<string | null>(null);
  const [deletePersonConfirmOpen, setDeletePersonConfirmOpen] = useState(false);
  const [dialogBusy, setDialogBusy] = useState(false);

  const settlementsByItem = useMemo(() => {
    const map = new Map<string, typeof iouSettlements>();
    for (const st of iouSettlements) {
      if (st.deletedAt != null) continue;
      const list = map.get(st.iouItemId);
      if (list) list.push(st);
      else map.set(st.iouItemId, [st]);
    }
    return map;
  }, [iouSettlements]);

  const txTypeById = useMemo(
    () => new Map(transactions.map((t) => [t.id, t.type])),
    [transactions],
  );

  const openSettleSheet = (item: IouItem) => {
    haptics.selection();
    setSettlingItem(item);
    setPayCurrency(item.currencyCode);
    setPayAmountInput(String(minorToMajorNumber(item.remainingAmountMinor, item.currencyCode)));
    setRateInput('');
    const matchingWallet = activeAccounts.find(
      (a) => a.currencyCode.toUpperCase() === item.currencyCode.toUpperCase(),
    );
    setWalletId(matchingWallet?.id ?? null);
    setSettleNote('');
  };

  const handleSelectPayCurrency = (nextCode: string) => {
    setPayCurrency(nextCode);
    setCurrencyPickerOpen(false);
    const matching = activeAccounts.find(
      (a) => a.currencyCode.toUpperCase() === nextCode.toUpperCase(),
    );
    setWalletId(matching?.id ?? null);

    if (settlingItem) {
      if (nextCode.toUpperCase() === settlingItem.currencyCode.toUpperCase()) {
        setPayAmountInput(
          String(minorToMajorNumber(settlingItem.remainingAmountMinor, settlingItem.currencyCode)),
        );
        setRateInput('');
      } else {
        const direct = resolveExchangeRate(settlingItem.currencyCode, nextCode, exchangeRates);
        if (direct?.rate) {
          const converted = convertMinorAmount(
            settlingItem.remainingAmountMinor,
            settlingItem.currencyCode,
            nextCode,
            direct.rate,
          );
          if (converted != null && converted > 0) {
            setPayAmountInput(String(minorToMajorNumber(converted, nextCode)));
          }
        }
        const inv = resolveExchangeRate(nextCode, settlingItem.currencyCode, exchangeRates);
        setRateInput(inv?.rate ? String(inv.rate) : '');
      }
    }
  };

  const isCrossCurrency =
    settlingItem != null &&
    payCurrency.toUpperCase() !== settlingItem.currencyCode.toUpperCase();

  const effectiveRate = useMemo(() => {
    if (!settlingItem || !isCrossCurrency) return null;
    const manual = Number(rateInput.replace(/,/g, '.'));
    if (Number.isFinite(manual) && manual > 0) return manual;
    return resolveExchangeRate(payCurrency, settlingItem.currencyCode, exchangeRates)?.rate ?? null;
  }, [settlingItem, isCrossCurrency, rateInput, payCurrency, exchangeRates]);

  const previewAppliedMinor = useMemo(() => {
    if (!settlingItem) return null;
    const payMinor = parseAmountToMinor(payAmountInput, payCurrency);
    if (!payMinor || payMinor <= 0) return null;
    if (!isCrossCurrency) return Math.min(settlingItem.remainingAmountMinor, payMinor);
    if (!effectiveRate) return null;
    const converted = convertMinorAmount(
      payMinor,
      payCurrency,
      settlingItem.currencyCode,
      effectiveRate,
    );
    return converted != null ? Math.min(settlingItem.remainingAmountMinor, converted) : null;
  }, [settlingItem, payAmountInput, payCurrency, isCrossCurrency, effectiveRate]);

  const handleConfirmSettle = async () => {
    if (!settlingItem || submitting) return;
    const payMinor = parseAmountToMinor(payAmountInput, payCurrency);
    if (!payMinor || payMinor <= 0) {
      showAlert('Invalid Amount', 'Please enter a repayment amount greater than zero.');
      return;
    }
    if (isCrossCurrency && (!effectiveRate || effectiveRate <= 0)) {
      showAlert(
        'Exchange Rate Required',
        `Enter the exchange rate from ${payCurrency} to ${settlingItem.currencyCode}.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      await settleIouItem({
        iouItemId: settlingItem.id,
        amountMinor: payMinor,
        paymentCurrencyCode: payCurrency,
        accountId: walletId,
        exchangeRate: effectiveRate,
        note: settleNote.trim() || null,
      });
      haptics.success();
      setSettlingItem(null);
      showToast('Settlement recorded');
    } catch (err) {
      showAlert('Could Not Settle', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleShareSummary = async () => {
    if (!person) return;
    haptics.selection();
    const message = formatPersonShareSummary(person, personItems);
    if (Platform.OS === 'web') {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(message);
          showToast('Summary copied to clipboard');
          return;
        }
      } catch {
        // Fall through to alert
      }
      showAlert('Split Summary', message);
      return;
    }
    try {
      await Share.share({ message });
    } catch {
      showAlert('Split Summary', message);
    }
  };

  const handleOffset = (currencyCode: string) => {
    if (!person) return;
    haptics.selection();
    setOffsetCurrencyTarget(currencyCode);
  };

  const confirmOffset = async () => {
    if (!person || !offsetCurrencyTarget || dialogBusy) return;
    setDialogBusy(true);
    try {
      const code = offsetCurrencyTarget;
      const res = await offsetPersonIous(person.id, code);
      setOffsetCurrencyTarget(null);
      if (res.offsetMinor > 0) {
        haptics.success();
        showToast(`Canceled out ${formatMoney(res.offsetMinor, code)}`);
      }
    } finally {
      setDialogBusy(false);
    }
  };

  const handleWriteOff = (item: IouItem) => {
    haptics.selection();
    setWriteOffTarget(item);
  };

  const confirmWriteOff = async () => {
    if (!writeOffTarget || dialogBusy) return;
    setDialogBusy(true);
    try {
      await writeOffIouItem(writeOffTarget.id);
      haptics.success();
      setWriteOffTarget(null);
      showToast('Balance written off');
    } catch (err) {
      showAlert('Could Not Forgive Balance', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setDialogBusy(false);
    }
  };

  const handleDeletePerson = () => {
    if (!person) return;
    haptics.selection();
    setDeletePersonConfirmOpen(true);
  };

  const confirmDeletePerson = async () => {
    if (!person || dialogBusy) return;
    setDialogBusy(true);
    try {
      await deleteIouPerson(person.id, { force: openItems.length > 0 });
      haptics.success();
      setDeletePersonConfirmOpen(false);
      safeGoBack();
    } catch (err) {
      showAlert('Cannot Remove', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setDialogBusy(false);
    }
  };

  if (!person || !summary) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
        <ResponsiveHeader title="Person" />
        <EmptyState
          title="Person not found"
          description="This person may have been removed."
          actionLabel="Go back"
          onAction={() => safeGoBack()}
        />
      </SafeAreaView>
    );
  }

  const openItems = personItems.filter((i) => isIouOpen(i));
  const closedItems = personItems.filter((i) => !isIouOpen(i));
  const masked = settings.hideBalances;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <ResponsiveHeader
        title={person.name}
        right={
          <View style={styles.headerActions}>
            <Pressable
              onPress={() => void handleShareSummary()}
              accessibilityLabel="Share summary"
              style={styles.iconBtn}
            >
              <Share2 size={19} color={colors.accent} />
            </Pressable>
            <Pressable
              onPress={handleDeletePerson}
              accessibilityLabel="Remove person"
              style={styles.iconBtn}
            >
              <Trash2 size={19} color={colors.textSecondary} />
            </Pressable>
          </View>
        }
      />

      <ScrollView
        contentContainerStyle={[styles.content, desktopStyle]}
        showsVerticalScrollIndicator={false}
      >
        {/* Balance Overview Card */}
        <Card style={[styles.heroCard, getElevation(1, isDark)]}>
          <View style={styles.heroHeader}>
            <View style={[styles.avatarLg, { backgroundColor: person.avatarColor }]}>
              <Text style={styles.avatarLgText}>{getInitials(person.name)}</Text>
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={[TYPOGRAPHY.subtitle, { color: colors.textPrimary, fontWeight: '700' }]}>
                {person.name}
              </Text>
              {summary.balancesByCurrency.length === 0 ? (
                <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
                  All settled up
                </Text>
              ) : (
                summary.balancesByCurrency.map((bal) => (
                  <Text
                    key={bal.currencyCode}
                    style={[
                      TYPOGRAPHY.bodyMedium,
                      TABULAR_NUMS,
                      {
                        color: bal.netMinor >= 0 ? colors.accent : colors.expense,
                        fontWeight: '700',
                      },
                    ]}
                  >
                    {masked
                      ? '••••'
                      : bal.netMinor >= 0
                        ? `Owes you ${formatMoney(bal.netMinor, bal.currencyCode)}`
                        : `You owe ${formatMoney(Math.abs(bal.netMinor), bal.currencyCode)}`}
                  </Text>
                ))
              )}
            </View>
          </View>

          <View style={styles.heroButtons}>
            <Pressable
              onPress={() => void handleShareSummary()}
              style={[
                styles.heroActionBtn,
                { backgroundColor: colors.accentSoft, borderColor: colors.accent },
              ]}
            >
              <Share2 size={14} color={colors.accent} />
              <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '700' }]}>
                {Platform.OS === 'web' ? 'Copy Summary' : 'Share Summary'}
              </Text>
            </Pressable>

            {summary.offsettableCurrencies.map((code) => (
              <Pressable
                key={code}
                onPress={() => handleOffset(code)}
                style={[
                  styles.heroActionBtn,
                  { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                ]}
              >
                <ArrowLeftRight size={14} color={colors.textPrimary} />
                <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '700' }]}>
                  Cancel Out {code}
                </Text>
              </Pressable>
            ))}
          </View>
        </Card>

        {/* Open Items */}
        {openItems.length > 0 && (
          <View style={styles.section}>
            <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
              OPEN BALANCES ({openItems.length})
            </Text>
            {openItems.map((item) => {
              const paidMinor = item.originalAmountMinor - item.remainingAmountMinor;
              const progressPct =
                item.originalAmountMinor > 0
                  ? Math.min(100, (paidMinor / item.originalAmountMinor) * 100)
                  : 0;
              return (
                <Card key={item.id} style={styles.itemCard}>
                  <View style={styles.itemTop}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text
                        style={[
                          TYPOGRAPHY.bodyMedium,
                          { color: colors.textPrimary, fontWeight: '700' },
                        ]}
                      >
                        {item.note || (item.direction === 'owed_to_me' ? 'Split expense' : 'Borrowed')}
                      </Text>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                        {formatShortDate(item.occurredAt)} ·{' '}
                        {item.direction === 'owed_to_me' ? 'Owes you' : 'You owe'}
                      </Text>
                    </View>
                    <Text
                      style={[
                        TYPOGRAPHY.subtitle,
                        TABULAR_NUMS,
                        {
                          color: item.direction === 'owed_to_me' ? colors.accent : colors.expense,
                          fontWeight: '700',
                        },
                      ]}
                    >
                      {masked ? '••••' : formatMoney(item.remainingAmountMinor, item.currencyCode)}
                    </Text>
                  </View>

                  {item.status === 'partial' && !masked && (
                    <View style={styles.partialBlock}>
                      <View style={[styles.partialTrack, { backgroundColor: colors.surfaceSubtle }]}>
                        <View
                          style={[
                            styles.partialFill,
                            { width: `${progressPct}%`, backgroundColor: colors.accent },
                          ]}
                        />
                      </View>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, fontSize: 11 }]}>
                        {formatMoney(paidMinor, item.currencyCode)} settled of{' '}
                        {formatMoney(item.originalAmountMinor, item.currencyCode)}
                      </Text>
                    </View>
                  )}

                  <View style={styles.itemActions}>
                    <Pressable
                      onPress={() => openSettleSheet(item)}
                      style={[styles.settleBtn, { backgroundColor: colors.accent }]}
                    >
                      <CheckCircle2 size={14} color="#FFFFFF" />
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          { color: '#FFFFFF', fontWeight: '700' },
                        ]}
                      >
                        Settle / Partial
                      </Text>
                    </Pressable>

                    {item.direction === 'owed_to_me' && (
                      <Pressable
                        onPress={() => handleWriteOff(item)}
                        style={[
                          styles.writeOffBtn,
                          { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                        ]}
                      >
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                          Forgive
                        </Text>
                      </Pressable>
                    )}
                  </View>

                  {(settlementsByItem.get(item.id)?.length ?? 0) > 0 && !masked && (
                    <View style={[styles.settlementTrail, { borderTopColor: colors.hairline }]}>
                      {settlementsByItem.get(item.id)!.map((st) => (
                        <Text
                          key={st.id}
                          style={[TYPOGRAPHY.caption, { color: colors.textTertiary, fontSize: 11 }]}
                        >
                          • {st.kind === 'offset' ? 'Canceled out' : st.kind === 'write_off' ? 'Forgiven' : 'Paid'}{' '}
                          {formatMoney(st.amountMinor, st.currencyCode)} ({formatShortDate(st.occurredAt)})
                          {st.note ? ` · ${st.note}` : ''}
                        </Text>
                      ))}
                    </View>
                  )}
                </Card>
              );
            })}
          </View>
        )}

        {/* History / Settled */}
        {closedItems.length > 0 && (
          <View style={styles.section}>
            <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
              HISTORY ({closedItems.length})
            </Text>
            {closedItems.map((item) => (
              <Card key={item.id} style={[styles.itemCard, { opacity: 0.78 }]}>
                <View style={styles.itemTop}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                      {item.note || 'Shared balance'}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      {formatShortDate(item.occurredAt)}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text
                      style={[
                        TYPOGRAPHY.bodyMedium,
                        TABULAR_NUMS,
                        { color: colors.textSecondary },
                      ]}
                    >
                      {masked ? '••••' : formatMoney(item.originalAmountMinor, item.currencyCode)}
                    </Text>
                    <Badge
                      label={item.status === 'written_off' ? 'Written off' : 'Settled'}
                      tone={item.status === 'written_off' ? 'warning' : 'accent'}
                    />
                  </View>
                </View>

                {(settlementsByItem.get(item.id)?.length ?? 0) > 0 && !masked && (
                  <View style={[styles.settlementTrail, { borderTopColor: colors.hairline }]}>
                    {settlementsByItem.get(item.id)!.map((st) => (
                      <Text
                        key={st.id}
                        style={[TYPOGRAPHY.caption, { color: colors.textTertiary, fontSize: 11 }]}
                      >
                        • {st.kind === 'offset' ? 'Canceled out' : st.kind === 'write_off' ? 'Forgiven' : 'Paid'}{' '}
                        {formatMoney(st.amountMinor, st.currencyCode)} ({formatShortDate(st.occurredAt)})
                        {st.note ? ` · ${st.note}` : ''}
                      </Text>
                    ))}
                  </View>
                )}
              </Card>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Redesigned Settle / Partial / Cross-Currency Sheet */}
      <BottomSheet
        visible={settlingItem != null}
        onClose={() => setSettlingItem(null)}
        title={
          settlingItem?.direction === 'owed_to_me'
            ? `Repayment from ${person.name}`
            : `Repayment to ${person.name}`
        }
        subtitle={
          settlingItem
            ? `Remaining: ${formatMoney(settlingItem.remainingAmountMinor, settlingItem.currencyCode)}`
            : undefined
        }
        maxHeightPct={0.88}
        stickyFooter
        footer={
          <View style={{ gap: SPACING.xs }}>
            {previewAppliedMinor != null && settlingItem && (
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.accent, fontWeight: '600', textAlign: 'center' },
                ]}
              >
                Applies {formatMoney(previewAppliedMinor, settlingItem.currencyCode)} toward balance · Does not count as income
              </Text>
            )}
            <Button
              title={submitting ? 'Saving...' : 'Confirm Settlement'}
              onPress={() => void handleConfirmSettle()}
              disabled={submitting}
            />
          </View>
        }
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.sheetBody}
        >
          {/* Quick fill chips for same-currency partial/full settlement */}
          {settlingItem && !isCrossCurrency && (
            <View style={styles.quickFillRow}>
              {[
                { label: 'Full (100%)', ratio: 1 },
                { label: 'Half (50%)', ratio: 0.5 },
                { label: 'Quarter (25%)', ratio: 0.25 },
              ].map((opt) => (
                <Pressable
                  key={opt.label}
                  onPress={() => {
                    haptics.selection();
                    const minor = Math.max(1, Math.round(settlingItem.remainingAmountMinor * opt.ratio));
                    setPayAmountInput(String(minorToMajorNumber(minor, settlingItem.currencyCode)));
                  }}
                  style={[
                    styles.quickFillChip,
                    { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                  ]}
                >
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]}>
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}

          <View style={styles.amountCurrencyRow}>
            <View style={{ flex: 1 }}>
              <InputField
                label={`Amount (${payCurrency})`}
                value={payAmountInput}
                onChangeText={setPayAmountInput}
                keyboardType="decimal-pad"
                placeholder="0.00"
              />
            </View>
            <Pressable
              onPress={() => {
                haptics.selection();
                setCurrencyPickerOpen(true);
              }}
              style={[
                styles.currencyBtn,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}
            >
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, fontWeight: '700' }]}>
                {payCurrency}
              </Text>
              <ChevronDown size={14} color={colors.textSecondary} />
            </Pressable>
          </View>

          {isCrossCurrency && settlingItem && (
            <InputField
              label={`Exchange Rate (1 ${payCurrency} = ? ${settlingItem.currencyCode})`}
              value={rateInput}
              onChangeText={setRateInput}
              keyboardType="decimal-pad"
              placeholder={effectiveRate ? String(effectiveRate) : 'Enter rate'}
            />
          )}

          <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
            {settlingItem?.direction === 'owed_to_me'
              ? 'DEPOSIT INTO WALLET (OPTIONAL)'
              : 'PAY FROM WALLET (OPTIONAL)'}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
          >
            <Pressable
              onPress={() => {
                haptics.selection();
                setWalletId(null);
              }}
              style={[
                styles.selectChip,
                {
                  backgroundColor: walletId === null ? colors.accentSoft : colors.surfaceSubtle,
                  borderColor: walletId === null ? colors.accent : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  {
                    color: walletId === null ? colors.accent : colors.textPrimary,
                    fontWeight: '600',
                  },
                ]}
              >
                No wallet change
              </Text>
            </Pressable>
            {activeAccounts
              .filter((a) => a.currencyCode.toUpperCase() === payCurrency.toUpperCase())
              .map((acc) => {
                const active = walletId === acc.id;
                return (
                  <Pressable
                    key={acc.id}
                    onPress={() => {
                      haptics.selection();
                      setWalletId(acc.id);
                    }}
                    style={[
                      styles.selectChip,
                      {
                        backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                        borderColor: active ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Wallet
                      size={13}
                      color={active ? colors.accent : colors.textSecondary}
                    />
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        { color: active ? colors.accent : colors.textPrimary, fontWeight: '600' },
                      ]}
                    >
                      {acc.name}
                    </Text>
                  </Pressable>
                );
              })}
          </ScrollView>

          <InputField
            label="Note (optional)"
            value={settleNote}
            onChangeText={setSettleNote}
            placeholder="e.g. Paid via Whish, Cash..."
          />
        </ScrollView>
      </BottomSheet>

      <CurrencyPickerDialog
        visible={currencyPickerOpen}
        value={payCurrency}
        onSelect={handleSelectPayCurrency}
        onClose={() => setCurrencyPickerOpen(false)}
      />

      {/* Write Off ConfirmDialog */}
      <ConfirmDialog
        visible={writeOffTarget != null}
        title="Forgive remaining balance?"
        message={
          writeOffTarget?.sourceTransactionId &&
          txTypeById.get(writeOffTarget.sourceTransactionId) === 'expense'
            ? `${person.name} will no longer owe this amount, and the unpaid balance will be absorbed into your own expense & budget totals.`
            : `${person.name} will no longer owe this remaining balance. Your wallet balances remain unchanged.`
        }
        confirmLabel="Forgive Balance"
        destructive
        loading={dialogBusy}
        preview={
          writeOffTarget
            ? {
                label: writeOffTarget.note || 'Shared balance',
                value: masked
                  ? '••••'
                  : formatMoney(writeOffTarget.remainingAmountMinor, writeOffTarget.currencyCode),
                sublabel:
                  writeOffTarget.sourceTransactionId &&
                  txTypeById.get(writeOffTarget.sourceTransactionId) === 'expense'
                    ? 'Absorbed into your personal spending'
                    : 'Closed as written off · Wallet unchanged',
              }
            : null
        }
        onCancel={() => setWriteOffTarget(null)}
        onConfirm={() => void confirmWriteOff()}
      />

      {/* Offset Mutual Balances ConfirmDialog */}
      <ConfirmDialog
        visible={offsetCurrencyTarget != null}
        title={offsetCurrencyTarget ? `Cancel out ${offsetCurrencyTarget} balances?` : 'Cancel out balances?'}
        message={`Cancel out overlapping ${offsetCurrencyTarget ?? ''} amounts between what ${person.name} owes you and what you owe ${person.name}. No wallet balances will change.`}
        confirmLabel="Cancel Out"
        loading={dialogBusy}
        preview={
          offsetCurrencyTarget
            ? (() => {
                const bal = summary.balancesByCurrency.find(
                  (b) => b.currencyCode === offsetCurrencyTarget,
                );
                const overlap = bal ? Math.min(bal.owedToMeMinor, bal.iOweMinor) : 0;
                return {
                  label: `Mutual overlap with ${person.name}`,
                  value: masked ? '••••' : formatMoney(overlap, offsetCurrencyTarget),
                  sublabel: 'Cancels both directions · Zero cash movement',
                };
              })()
            : null
        }
        onCancel={() => setOffsetCurrencyTarget(null)}
        onConfirm={() => void confirmOffset()}
      />

      {/* Delete Person ConfirmDialog */}
      <ConfirmDialog
        visible={deletePersonConfirmOpen}
        title={`Delete ${person.name}?`}
        message={
          openItems.length > 0
            ? `${person.name} still has ${openItems.length} open ${
                openItems.length === 1 ? 'balance' : 'balances'
              }. Deleting removes those open balances while keeping your wallet balances intact.`
            : `Remove ${person.name} from your Shared & Splits list?`
        }
        confirmLabel="Delete"
        destructive
        loading={dialogBusy}
        preview={{
          label: person.name,
          value:
            openItems.length > 0
              ? `${openItems.length} open`
              : 'All settled',
          sublabel:
            openItems.length > 0
              ? 'Open balances will also be removed'
              : 'No open balances',
        }}
        onCancel={() => setDeletePersonConfirmOpen(false)}
        onConfirm={() => void confirmDeletePerson()}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBtn: {
    padding: 6,
  },
  content: {
    padding: SPACING.md,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  heroCard: {
    padding: SPACING.md,
    gap: SPACING.md,
  },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  avatarLg: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLgText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  heroButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  heroActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  section: {
    gap: SPACING.sm,
  },
  itemCard: {
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  itemTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  partialBlock: {
    gap: 4,
  },
  partialTrack: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  partialFill: {
    height: '100%',
  },
  itemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: 2,
  },
  settlementTrail: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: SPACING.xs,
    gap: 3,
  },
  settleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: RADII.pill,
  },
  writeOffBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sheetBody: {
    gap: SPACING.md,
    paddingBottom: SPACING.md,
  },
  quickFillRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  quickFillChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  amountCurrencyRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: SPACING.sm,
  },
  currencyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 48,
    paddingHorizontal: 14,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipRow: {
    gap: SPACING.xs,
    paddingVertical: 2,
  },
  selectChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
});
