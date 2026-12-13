import React, { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { Text } from '@/components/Typography';
import { CategorySelectField } from '@/components/CategoryPicker';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  CalendarClock,
  Check,
  Pause,
  Pencil,
  Play,
  Plus,
  SkipForward,
  Trash2,
} from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { RecurrenceFrequency, RecurringRule } from '@/types/domain';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  CloudPullToRefresh,
  EmptyState,
  IconBadge,
  InputField,
  SegmentedControl,
} from '@/components/ui';
import {
  convertMinorAmount,
  formatMoney,
  parseAmountToMinor,
  resolveExchangeRate,
} from '@/utils/money';
import { toDateKey } from '@/utils/date';
import { normalizeRecurringToMonthlyMinor } from '@/services/insights/engine';
import { haptics } from '@/utils/haptics';

const FREQUENCY_OPTIONS: readonly { value: RecurrenceFrequency; label: string }[] = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Biweekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'yearly', label: 'Yearly' },
  { value: 'custom_days', label: 'Custom Days' },
];

export default function RecurringScreen() {
  const { colors } = useTheme();
  const { isDesktop } = useResponsive();
  const desktopContentStyle = useDesktopContentStyle();
  const recurringRules = useFinanceStore((s) => s.recurringRules);
  const accounts = useFinanceStore((s) => s.accounts);
  const categories = useFinanceStore((s) => s.categories);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const settings = useFinanceStore((s) => s.settings);
  const addRecurringRule = useFinanceStore((s) => s.addRecurringRule);
  const updateRecurringRule = useFinanceStore((s) => s.updateRecurringRule);
  const deleteRecurringRule = useFinanceStore((s) => s.deleteRecurringRule);
  const confirmRecurringOccurrence = useFinanceStore((s) => s.confirmRecurringOccurrence);
  const skipRecurringOccurrence = useFinanceStore((s) => s.skipRecurringOccurrence);
  const rescheduleRecurringOccurrence = useFinanceStore((s) => s.rescheduleRecurringOccurrence);

  const [tab, setTab] = useState<'active' | 'paused'>('active');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);

  // Add / Edit Rule sheet
  const amountRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const customDaysRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const startDateRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const endDateRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const reminderDaysRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const notesRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringRule | null>(null);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<'expense' | 'income' | 'transfer'>('expense');
  const [amountInput, setAmountInput] = useState('');
  const [accountId, setAccountId] = useState<string>('');
  const [toAccountId, setToAccountId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [frequency, setFrequency] = useState<RecurrenceFrequency>('monthly');
  const [customDays, setCustomDays] = useState('30');
  const [startDate, setStartDate] = useState(toDateKey(new Date()));
  const [endDate, setEndDate] = useState('');
  const [reminderDays, setReminderDays] = useState('2');
  const [isSubscription, setIsSubscription] = useState(true);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Reschedule sheet
  const [rescheduleRule, setRescheduleRule] = useState<RecurringRule | null>(null);
  const [newDueDate, setNewDueDate] = useState('');
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);

  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.deletedAt && !a.isArchived),
    [accounts],
  );
  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const filteredRules = useMemo(
    () =>
      recurringRules
        .filter((r) => !r.deletedAt && (tab === 'paused' ? r.isPaused : !r.isPaused))
        .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate)),
    [recurringRules, tab],
  );

  const subscriptionSummary = useMemo(() => {
    let monthlyBaseMinor = 0;
    let count = 0;
    for (const rule of recurringRules) {
      if (rule.deletedAt || rule.isPaused || rule.type !== 'expense') continue;
      count += 1;
      const monthlyNative = normalizeRecurringToMonthlyMinor(
        rule.amountMinor,
        rule.frequency,
        rule.customIntervalDays,
      );
      if (rule.currencyCode === settings.baseCurrency) {
        monthlyBaseMinor += monthlyNative;
      } else {
        const rate = resolveExchangeRate(rule.currencyCode, settings.baseCurrency, exchangeRates);
        const conv = convertMinorAmount(monthlyNative, rule.currencyCode, settings.baseCurrency, rate?.rate);
        if (conv !== null) monthlyBaseMinor += conv;
      }
    }
    return {
      count,
      monthlyBaseMinor,
      yearlyBaseMinor: monthlyBaseMinor * 12,
    };
  }, [exchangeRates, recurringRules, settings.baseCurrency]);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setType('expense');
    setAmountInput('');
    setAccountId(settings.lastUsedAccountId ?? activeAccounts[0]?.id ?? '');
    setToAccountId(activeAccounts[1]?.id ?? null);
    setCategoryId(categories.find((c) => !c.deletedAt && c.id === 'cat_subscriptions')?.id ?? null);
    setFrequency('monthly');
    setCustomDays('30');
    setStartDate(toDateKey(new Date()));
    setEndDate('');
    setReminderDays('2');
    setIsSubscription(true);
    setNotes('');
    setFormError(null);
    setSheetOpen(true);
  };

  const openEdit = (rule: RecurringRule) => {
    setEditing(rule);
    setTitle(rule.title);
    setType(rule.type);
    const digits = rule.currencyCode === 'LBP' || rule.currencyCode === 'JPY' ? 0 : 2;
    setAmountInput(String(rule.amountMinor / 10 ** digits));
    setAccountId(rule.accountId);
    setToAccountId(rule.toAccountId);
    setCategoryId(rule.categoryId);
    setFrequency(rule.frequency);
    setCustomDays(String(rule.customIntervalDays ?? 30));
    setStartDate(rule.startDate);
    setEndDate(rule.endDate ?? '');
    setReminderDays(String(rule.reminderDaysBefore));
    setIsSubscription(rule.isSubscription);
    setNotes(rule.notes ?? '');
    setFormError(null);
    setSheetOpen(true);
  };

  const handleSave = async () => {
    const trimmed = title.trim();
    if (!trimmed) {
      setFormError('Enter a title for this recurring entry.');
      return;
    }
    const account = accountMap.get(accountId);
    if (!account) {
      setFormError('Create or select an account first.');
      return;
    }
    const minor = parseAmountToMinor(amountInput, account.currencyCode);
    if (!minor || minor <= 0) {
      setFormError('Enter a valid positive amount.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate.trim())) {
      setFormError('Start date must use YYYY-MM-DD format.');
      return;
    }
    const cleanEnd = endDate.trim() || null;
    if (cleanEnd && !/^\d{4}-\d{2}-\d{2}$/.test(cleanEnd)) {
      setFormError('End date must use YYYY-MM-DD format.');
      return;
    }
    const remDays = Math.max(0, Math.min(30, Number.parseInt(reminderDays, 10) || 0));
    const interval = frequency === 'custom_days' ? Math.max(1, Number.parseInt(customDays, 10) || 30) : null;

    setSaving(true);
    try {
      if (editing) {
        await updateRecurringRule(editing.id, {
          title: trimmed,
          type,
          amountMinor: minor,
          currencyCode: account.currencyCode,
          accountId: account.id,
          toAccountId: type === 'transfer' ? toAccountId : null,
          categoryId: type === 'transfer' ? null : categoryId,
          frequency,
          customIntervalDays: interval,
          startDate: startDate.trim(),
          endDate: cleanEnd,
          reminderDaysBefore: remDays,
          isSubscription: type === 'expense' ? isSubscription : false,
          notes: notes.trim() || null,
        });
      } else {
        await addRecurringRule({
          title: trimmed,
          type,
          amountMinor: minor,
          currencyCode: account.currencyCode,
          accountId: account.id,
          toAccountId: type === 'transfer' ? toAccountId : null,
          categoryId: type === 'transfer' ? null : categoryId,
          frequency,
          customIntervalDays: interval,
          startDate: startDate.trim(),
          endDate: cleanEnd,
          reminderDaysBefore: remDays,
          isSubscription: type === 'expense' ? isSubscription : false,
          notes: notes.trim() || null,
        });
      }
      haptics.success();
      setSheetOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirm = async (rule: RecurringRule) => {
    setBusyRuleId(rule.id);
    setFeedback(null);
    try {
      await confirmRecurringOccurrence(rule.id, rule.nextDueDate);
      haptics.success();
      setFeedback(`Confirmed "${rule.title}" for ${rule.nextDueDate} and recorded transaction.`);
    } catch (err) {
      haptics.error();
      setFeedback(err instanceof Error ? err.message : 'Unable to confirm occurrence.');
    } finally {
      setBusyRuleId(null);
    }
  };

  const handleSkip = async (rule: RecurringRule) => {
    setBusyRuleId(rule.id);
    setFeedback(null);
    try {
      await skipRecurringOccurrence(rule.id, rule.nextDueDate);
      haptics.selection();
      setFeedback(`Skipped ${rule.nextDueDate} occurrence of "${rule.title}".`);
    } finally {
      setBusyRuleId(null);
    }
  };

  const handleRescheduleSubmit = async () => {
    if (!rescheduleRule) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDueDate.trim())) {
      setRescheduleError('Enter a valid date in YYYY-MM-DD format.');
      return;
    }
    setBusyRuleId(rescheduleRule.id);
    try {
      await rescheduleRecurringOccurrence(rescheduleRule.id, rescheduleRule.nextDueDate, newDueDate.trim());
      haptics.success();
      setFeedback(`Rescheduled "${rescheduleRule.title}" to ${newDueDate.trim()}.`);
      setRescheduleRule(null);
    } finally {
      setBusyRuleId(null);
    }
  };

  const todayKey = toDateKey(new Date());

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {isDesktop ? (
        <ResponsiveHeader
          title="Recurring & Subscriptions"
          hideBackOnDesktop
          right={(
            <Button
              title="Add Rule"
              size="sm"
              onPress={openCreate}
              leftElement={<Plus size={16} color={colors.onAccent} strokeWidth={2.4} />}
            />
          )}
        />
      ) : (
        <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
          <Pressable onPress={() => safeGoBack('/(tabs)')} accessibilityRole="button" style={styles.backBtn}>
            <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.9} />
          </Pressable>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Recurring & Subscriptions</Text>
          <Pressable onPress={openCreate} accessibilityRole="button" accessibilityLabel="Add recurring rule" style={styles.backBtn}>
            <Plus size={22} color={colors.accent} strokeWidth={2.2} />
          </Pressable>
        </View>
      )}

      <CloudPullToRefresh>
        {({ scrollProps }) => (
          <ScrollView
            contentContainerStyle={[styles.content, desktopContentStyle]}
            showsVerticalScrollIndicator={isDesktop}
            {...scrollProps}
          >
        {/* Subscription & Recurring Expense Summary */}
        <Card elevated style={styles.summaryCard}>
          <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
            Recurring Outflow Estimate ({subscriptionSummary.count} active)
          </Text>
          <View style={styles.summaryRow}>
            <View style={styles.summaryCol}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Estimated Monthly</Text>
              <Text style={[TYPOGRAPHY.amountLg, { color: colors.textPrimary, marginTop: 2 }]}>
                {formatMoney(subscriptionSummary.monthlyBaseMinor, settings.baseCurrency, { masked: settings.hideBalances })}
              </Text>
            </View>
            <View style={[styles.vDivider, { backgroundColor: colors.hairline }]} />
            <View style={styles.summaryCol}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Estimated Yearly</Text>
              <Text style={[TYPOGRAPHY.amountLg, { color: colors.textPrimary, marginTop: 2 }]}>
                {formatMoney(subscriptionSummary.yearlyBaseMinor, settings.baseCurrency, { masked: settings.hideBalances })}
              </Text>
            </View>
          </View>
        </Card>

        {feedback ? (
          <Card padding="sm" style={{ borderColor: colors.accent }}>
            <Text style={[TYPOGRAPHY.subheadline, { color: colors.textPrimary }]}>{feedback}</Text>
          </Card>
        ) : null}

        <SegmentedControl
          options={[
            { value: 'active', label: 'Upcoming & Active' },
            { value: 'paused', label: 'Paused' },
          ]}
          value={tab}
          onChange={setTab}
        />

        {filteredRules.length === 0 ? (
          <Card>
            <EmptyState
              icon="repeat"
              title={tab === 'paused' ? 'No Paused Rules' : 'No Recurring Items Yet'}
              description={
                tab === 'paused'
                  ? 'Paused subscriptions and bills appear here.'
                  : 'Track monthly bills, subscriptions, rent, or salary and confirm payments in one tap without duplicates.'
              }
              actionLabel={tab === 'active' ? 'Add Recurring Rule' : undefined}
              onAction={tab === 'active' ? openCreate : undefined}
            />
          </Card>
        ) : (
          filteredRules.map((rule) => {
            const cat = rule.categoryId ? categoryMap.get(rule.categoryId) : null;
            const acc = accountMap.get(rule.accountId);
            const isOverdue = !rule.isPaused && rule.nextDueDate <= todayKey;
            const isBusy = busyRuleId === rule.id;

            return (
              <Card key={rule.id} style={styles.ruleCard}>
                <View style={styles.ruleHeader}>
                  <IconBadge
                    name={cat?.icon ?? 'repeat'}
                    size={40}
                    color={cat?.color ?? colors.accent}
                    backgroundColor={cat?.color ? `${cat.color}1E` : colors.accentSoft}
                  />
                  <View style={styles.ruleCopy}>
                    <View style={styles.titleLine}>
                      <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, flexShrink: 1 }]} numberOfLines={1}>
                        {rule.title}
                      </Text>
                      {rule.isSubscription ? <Badge label="Sub" tone="accent" /> : null}
                      {isOverdue ? <Badge label="Due" tone="warning" /> : null}
                    </View>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      {acc?.name ?? 'Account'} · {rule.frequency.replace('_', ' ')} · Next: {rule.nextDueDate}
                    </Text>
                  </View>
                  <View style={styles.amountCol}>
                    <Text
                      style={[
                        TYPOGRAPHY.amountMd,
                        {
                          color:
                            rule.type === 'income'
                              ? colors.income
                              : rule.type === 'transfer'
                                ? colors.transfer
                                : colors.textPrimary,
                        },
                      ]}
                    >
                      {formatMoney(
                        rule.type === 'expense' ? -rule.amountMinor : rule.amountMinor,
                        rule.currencyCode,
                        { showSign: rule.type === 'income', masked: settings.hideBalances },
                      )}
                    </Text>
                  </View>
                </View>

                <View style={styles.actionsBar}>
                  {!rule.isPaused ? (
                    <>
                      <Button
                        title="Confirm"
                        size="sm"
                        loading={isBusy}
                        leftElement={<Check size={14} color={colors.onAccent} />}
                        onPress={() => handleConfirm(rule)}
                        style={styles.confirmBtn}
                      />
                      <Pressable
                        onPress={() => handleSkip(rule)}
                        disabled={isBusy}
                        accessibilityRole="button"
                        accessibilityLabel={`Skip ${rule.title}`}
                        style={[styles.iconPill, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
                      >
                        <SkipForward size={15} color={colors.textSecondary} />
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          setRescheduleRule(rule);
                          setNewDueDate(rule.nextDueDate);
                          setRescheduleError(null);
                        }}
                        disabled={isBusy}
                        accessibilityRole="button"
                        accessibilityLabel={`Reschedule ${rule.title}`}
                        style={[styles.iconPill, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
                      >
                        <CalendarClock size={15} color={colors.textSecondary} />
                      </Pressable>
                    </>
                  ) : null}

                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      updateRecurringRule(rule.id, { isPaused: !rule.isPaused });
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={rule.isPaused ? `Resume ${rule.title}` : `Pause ${rule.title}`}
                    style={[styles.iconPill, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
                  >
                    {rule.isPaused ? (
                      <Play size={15} color={colors.accent} />
                    ) : (
                      <Pause size={15} color={colors.textSecondary} />
                    )}
                  </Pressable>
                  <Pressable
                    onPress={() => openEdit(rule)}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${rule.title}`}
                    style={[styles.iconPill, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
                  >
                    <Pencil size={15} color={colors.textSecondary} />
                  </Pressable>
                </View>
              </Card>
            );
          })
        )}
          </ScrollView>
        )}
      </CloudPullToRefresh>

      {/* Add / Edit Rule BottomSheet */}
      <BottomSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editing ? 'Edit Recurring Rule' : 'New Recurring Rule'}
        footer={
          <View style={styles.footerStack}>
            <Button
              title={editing ? 'Save Changes' : 'Create Rule'}
              onPress={handleSave}
              loading={saving}
              fullWidth
            />
            {editing ? (
              <Button
                title="Delete Rule"
                variant="danger"
                size="sm"
                leftElement={<Trash2 size={14} color={colors.expense} />}
                onPress={async () => {
                  await deleteRecurringRule(editing.id);
                  haptics.warning();
                  setSheetOpen(false);
                }}
                fullWidth
              />
            ) : null}
          </View>
        }
      >
        <View style={styles.sheetFields}>
          <SegmentedControl
            options={[
              { value: 'expense', label: 'Expense' },
              { value: 'income', label: 'Income' },
              { value: 'transfer', label: 'Transfer' },
            ]}
            value={type}
            onChange={setType}
            size="sm"
          />

          <InputField
            label="Title"
            value={title}
            onChangeText={(t) => {
              setTitle(t);
              setFormError(null);
            }}
            placeholder="e.g. Internet, Rent, Salary"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => amountRef.current?.focus()}
          />

          <InputField
            ref={amountRef}
            label={`Amount (${accountMap.get(accountId)?.currencyCode ?? settings.baseCurrency})`}
            value={amountInput}
            onChangeText={(t) => {
              setAmountInput(t);
              setFormError(null);
            }}
            keyboardType="decimal-pad"
            placeholder="45.00"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() =>
              (frequency === 'custom_days' ? customDaysRef.current : startDateRef.current)?.focus()
            }
          />

          <View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 6 }]}>Account</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {activeAccounts.map((acc) => {
                const selected = accountId === acc.id;
                return (
                  <Pressable
                    key={acc.id}
                    onPress={() => setAccountId(acc.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.surfaceSubtle,
                        borderColor: selected ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text style={[TYPOGRAPHY.caption, { color: selected ? colors.accent : colors.textPrimary }]}>
                      {acc.name} ({acc.currencyCode})
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {type === 'transfer' ? (
            <View>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 6 }]}>Destination Account</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {activeAccounts
                  .filter((a) => a.id !== accountId)
                  .map((acc) => {
                    const selected = toAccountId === acc.id;
                    return (
                      <Pressable
                        key={acc.id}
                        onPress={() => setToAccountId(acc.id)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: selected ? colors.accentSoft : colors.surfaceSubtle,
                            borderColor: selected ? colors.accent : colors.border,
                          },
                        ]}
                      >
                        <Text style={[TYPOGRAPHY.caption, { color: selected ? colors.accent : colors.textPrimary }]}>
                          {acc.name}
                        </Text>
                      </Pressable>
                    );
                  })}
              </ScrollView>
            </View>
          ) : (
            <CategorySelectField
              label="Category"
              kind={type === 'income' ? 'income' : 'expense'}
              selectedId={categoryId}
              onSelect={setCategoryId}
            />
          )}

          <View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 6 }]}>Frequency</Text>
            <View style={styles.wrapRow}>
              {FREQUENCY_OPTIONS.map((opt) => {
                const selected = frequency === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => setFrequency(opt.value)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.surfaceSubtle,
                        borderColor: selected ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text style={[TYPOGRAPHY.caption, { color: selected ? colors.accent : colors.textPrimary }]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {frequency === 'custom_days' ? (
            <InputField
              ref={customDaysRef}
              label="Repeat Every (Days)"
              value={customDays}
              onChangeText={(t) => setCustomDays(t.replace(/\D/g, '').slice(0, 3))}
              keyboardType="number-pad"
              placeholder="30"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => startDateRef.current?.focus()}
            />
          ) : null}

          <View style={styles.twoCol}>
            <InputField
              ref={startDateRef}
              label="Start Date"
              value={startDate}
              onChangeText={setStartDate}
              placeholder="YYYY-MM-DD"
              containerStyle={styles.flexField}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => endDateRef.current?.focus()}
            />
            <InputField
              ref={endDateRef}
              label="End Date (Optional)"
              value={endDate}
              onChangeText={setEndDate}
              placeholder="YYYY-MM-DD"
              containerStyle={styles.flexField}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => reminderDaysRef.current?.focus()}
            />
          </View>

          <InputField
            ref={reminderDaysRef}
            label="Remind Days Before"
            value={reminderDays}
            onChangeText={(t) => setReminderDays(t.replace(/\D/g, '').slice(0, 2))}
            keyboardType="number-pad"
            placeholder="2"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => notesRef.current?.focus()}
            error={formError}
          />

          {type === 'expense' ? (
            <View style={[styles.toggleRow, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <View style={styles.toggleCopy}>
                <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>Mark as Subscription</Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  Highlight in subscription cost insights
                </Text>
              </View>
              <Switch
                value={isSubscription}
                onValueChange={setIsSubscription}
                trackColor={{ false: colors.surfacePressed, true: colors.accent }}
                thumbColor="#FFFFFF"
              />
            </View>
          ) : null}

          <InputField
            ref={notesRef}
            label="Notes (Optional)"
            value={notes}
            onChangeText={setNotes}
            placeholder="Billing details or account note"
            returnKeyType="done"
          />
        </View>
      </BottomSheet>

      {/* Reschedule Sheet */}
      <BottomSheet
        visible={rescheduleRule !== null}
        onClose={() => setRescheduleRule(null)}
        title="Reschedule Occurrence"
        subtitle={rescheduleRule ? `Current due date: ${rescheduleRule.nextDueDate}` : undefined}
        footer={
          <Button
            title="Update Due Date"
            onPress={handleRescheduleSubmit}
            loading={busyRuleId !== null}
            fullWidth
          />
        }
      >
        <View style={styles.sheetFields}>
          <InputField
            label="New Due Date (YYYY-MM-DD)"
            value={newDueDate}
            onChangeText={(t) => {
              setNewDueDate(t);
              setRescheduleError(null);
            }}
            placeholder="2026-12-20"
            error={rescheduleError}
          />
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.sm,
    height: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { padding: SPACING.md, paddingBottom: 56, gap: SPACING.md },
  summaryCard: { gap: SPACING.sm },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  summaryCol: { flex: 1 },
  vDivider: { width: StyleSheet.hairlineWidth, height: 38 },
  ruleCard: { gap: SPACING.sm },
  ruleHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  ruleCopy: { flex: 1, gap: 2 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  amountCol: { alignItems: 'flex-end' },
  actionsBar: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  confirmBtn: { flex: 1 },
  iconPill: {
    width: 38,
    height: 38,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerStack: { gap: SPACING.xs },
  sheetFields: { gap: SPACING.md, paddingBottom: SPACING.sm },
  chipRow: { gap: 8, paddingVertical: 2 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  twoCol: { flexDirection: 'row', gap: SPACING.xs },
  flexField: { flex: 1 },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  toggleCopy: { flex: 1, gap: 2 },
});
