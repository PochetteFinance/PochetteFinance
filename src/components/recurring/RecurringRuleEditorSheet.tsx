import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { ArrowLeft, Check, ChevronRight, Trash2 } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { CategorySelectField } from '@/components/CategoryPicker';
import { SubscriptionBrandBadge } from '@/components/SubscriptionBrandBadge';
import {
  AccentSwitch,
  BottomSheet,
  Button,
  CalendarDateField,
  Divider,
  InputField,
  SegmentedControl,
} from '@/components/ui';
import { useFinanceStore } from '@/store/useFinanceStore';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import type { Account, Category, RecurrenceFrequency, RecurringRule } from '@/types/domain';
import { computeInitialNextDueDate, formatShortDate, toDateKey } from '@/utils/date';
import { haptics } from '@/utils/haptics';
import { formatMoney, parseAmountToMinor } from '@/utils/money';

const SERVICE_CATALOG_GROUPS: readonly {
  title: string;
  items: readonly string[];
}[] = [
  {
    title: 'Most used',
    items: ['Netflix', 'Spotify', 'Anghami', 'ChatGPT', 'Shahid', 'YouTube', 'iCloud+', 'Apple Music', 'Gemini'],
  },
  {
    title: 'Streaming & Video',
    items: ['Amazon Prime', 'Disney+', 'Apple TV+', 'HBO / Max', 'OSN+', 'STARZPLAY', 'beIN Sports', 'Crunchyroll', 'Twitch'],
  },
  {
    title: 'Music & Audio',
    items: ['YouTube Music', 'SoundCloud', 'Audible', 'TIDAL'],
  },
  {
    title: 'AI & Productivity',
    items: ['Claude', 'Perplexity', 'Notion', 'GitHub', 'Figma', 'Canva', 'Adobe', 'Microsoft 365', 'Grammarly', 'Zoom', 'Slack', 'Todoist', 'Evernote', 'Vercel', 'Supabase'],
  },
  {
    title: 'Cloud & Security',
    items: ['Google One', 'Dropbox', '1Password', 'Bitwarden', 'NordVPN', 'Proton VPN', 'ExpressVPN'],
  },
  {
    title: 'Gaming, Social & Learning',
    items: ['PlayStation', 'Xbox Game Pass', 'Steam', 'EA Play', 'Discord', 'Telegram', 'X Premium', 'Snapchat+', 'LinkedIn', 'Patreon', 'Duolingo', 'Coursera', 'Udemy', 'Strava', 'Uber One', 'Toters'],
  },
];

const FREQUENCY_OPTIONS: readonly { value: RecurrenceFrequency; label: string }[] = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Biweekly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'custom_days', label: 'Custom' },
];

const TYPE_OPTIONS: readonly { value: 'expense' | 'income' | 'transfer'; label: string }[] = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
];

const CATALOG_PREVIEW_SERVICES = ['ChatGPT', 'Netflix', 'Spotify', 'Gemini'] as const;

export interface RecurringRuleEditorSheetProps {
  visible: boolean;
  editing: RecurringRule | null;
  activeAccounts: readonly Account[];
  accountMap: ReadonlyMap<string, Account>;
  categories: readonly Category[];
  categoryMap: ReadonlyMap<string, Category>;
  baseCurrency: string;
  hideBalances: boolean;
  lastUsedAccountId: string | null | undefined;
  todayKey: string;
  onClose: () => void;
}

export const RecurringRuleEditorSheet = React.memo(function RecurringRuleEditorSheet({
  visible,
  editing,
  activeAccounts,
  accountMap,
  categories,
  categoryMap,
  baseCurrency,
  hideBalances,
  lastUsedAccountId,
  todayKey,
  onClose,
}: RecurringRuleEditorSheetProps) {
  const { colors } = useTheme();
  const addRecurringRule = useFinanceStore((s) => s.addRecurringRule);
  const updateRecurringRule = useFinanceStore((s) => s.updateRecurringRule);
  const deleteRecurringRule = useFinanceStore((s) => s.deleteRecurringRule);

  const [hasOpenedOnce, setHasOpenedOnce] = useState(visible);
  if (visible && !hasOpenedOnce) {
    setHasOpenedOnce(true);
  }

  const amountRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const customDaysRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const reminderDaysRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const notesRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const [title, setTitle] = useState('');
  const [type, setType] = useState<'expense' | 'income' | 'transfer'>('expense');
  const [amountInput, setAmountInput] = useState('');
  const [accountId, setAccountId] = useState<string>('');
  const [toAccountId, setToAccountId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [frequency, setFrequency] = useState<RecurrenceFrequency>('monthly');
  const [customDays, setCustomDays] = useState('30');
  const [startDate, setStartDate] = useState(() => toDateKey(new Date()));
  const [endDate, setEndDate] = useState('');
  const [reminderDays, setReminderDays] = useState('2');
  const [isSubscription, setIsSubscription] = useState(true);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [serviceCatalogOpen, setServiceCatalogOpen] = useState(false);
  const [serviceQuery, setServiceQuery] = useState('');
  const [moreOptionsOpen, setMoreOptionsOpen] = useState(false);

  const prevVisibleRef = useRef(false);
  useEffect(() => {
    const justOpened = visible && !prevVisibleRef.current;
    prevVisibleRef.current = visible;
    if (!justOpened) return;

    setServiceCatalogOpen(false);
    setServiceQuery('');
    setFormError(null);
    setSaving(false);

    if (editing) {
      setTitle(editing.title);
      setType(editing.type);
      const digits = editing.currencyCode === 'LBP' || editing.currencyCode === 'JPY' ? 0 : 2;
      setAmountInput(String(editing.amountMinor / 10 ** digits));
      setAccountId(editing.accountId);
      setToAccountId(editing.toAccountId);
      setCategoryId(editing.categoryId);
      setFrequency(editing.frequency);
      setCustomDays(String(editing.customIntervalDays ?? 30));
      setStartDate(editing.startDate);
      setEndDate(editing.endDate ?? '');
      setReminderDays(String(editing.reminderDaysBefore));
      setIsSubscription(editing.isSubscription);
      setNotes(editing.notes ?? '');
      setMoreOptionsOpen(Boolean(editing.endDate || editing.notes));
    } else {
      setTitle('');
      setType('expense');
      setAmountInput('');
      setAccountId(lastUsedAccountId ?? activeAccounts[0]?.id ?? '');
      setToAccountId(activeAccounts[1]?.id ?? null);
      setCategoryId(categories.find((c) => !c.deletedAt && c.id === 'cat_subscriptions')?.id ?? null);
      setFrequency('monthly');
      setCustomDays('30');
      setStartDate(toDateKey(new Date()));
      setEndDate('');
      setReminderDays('2');
      setIsSubscription(true);
      setNotes('');
      setMoreOptionsOpen(false);
    }
  }, [visible, editing, activeAccounts, categories, lastUsedAccountId]);

  const previewNextDue = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate.trim())) return null;
    return computeInitialNextDueDate(
      startDate.trim(),
      frequency,
      frequency === 'custom_days' ? Math.max(1, Number.parseInt(customDays, 10) || 30) : null,
      todayKey,
    );
  }, [startDate, frequency, customDays, todayKey]);

  const filteredCatalogGroups = useMemo(() => {
    if (!serviceCatalogOpen) return [];
    const q = serviceQuery.trim().toLowerCase();
    return SERVICE_CATALOG_GROUPS.map((group) => ({
      title: group.title,
      items: q ? group.items.filter((item) => item.toLowerCase().includes(q)) : group.items,
    })).filter((g) => g.items.length > 0);
  }, [serviceCatalogOpen, serviceQuery]);

  const destinationAccounts = useMemo(
    () => (type === 'transfer' ? activeAccounts.filter((a) => a.id !== accountId) : []),
    [type, activeAccounts, accountId],
  );

  if (!hasOpenedOnce) return null;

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
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const selectedAcc = accountMap.get(accountId);
  const previewCurrency = selectedAcc?.currencyCode ?? baseCurrency;
  const previewCat = categoryId ? categoryMap.get(categoryId) : null;
  const parsedMinor = parseAmountToMinor(amountInput, previewCurrency);
  const previewAmountMinor = parsedMinor && parsedMinor > 0 ? parsedMinor : 0;
  const freqLabel =
    frequency === 'custom_days'
      ? `Every ${customDays || '30'} days`
      : (FREQUENCY_OPTIONS.find((opt) => opt.value === frequency)?.label ?? 'Monthly');

  const freqSuffix =
    frequency === 'monthly'
      ? '/mo'
      : frequency === 'yearly'
        ? '/yr'
        : frequency === 'weekly'
          ? '/wk'
          : frequency === 'biweekly'
            ? '/2w'
            : frequency === 'quarterly'
              ? '/qtr'
              : `/${customDays || '30'}d`;

  const emptyPlaceholderName =
    type === 'income'
      ? 'Recurring income'
      : type === 'transfer'
        ? 'Recurring transfer'
        : isSubscription
          ? 'Subscription name'
          : 'Recurring bill';
  const fallbackPreviewIcon =
    previewCat?.icon ??
    (type === 'income' ? 'arrow-down-left' : type === 'transfer' ? 'arrow-left-right' : 'credit-card');

  const handleCloseSheet = () => {
    if (serviceCatalogOpen) {
      setServiceCatalogOpen(false);
      setServiceQuery('');
      return;
    }
    onClose();
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={handleCloseSheet}
      title={
        serviceCatalogOpen
          ? 'Popular services'
          : editing
            ? 'Edit recurring payment'
            : 'New recurring payment'
      }
      subtitle={
        serviceCatalogOpen
          ? 'Select a service to pre-fill its name and icon'
          : editing
            ? 'Adjust amount, schedule, or account'
            : 'Track subscriptions, bills, or regular income'
      }
      footer={
        serviceCatalogOpen ? undefined : (
          <View style={styles.footerStack}>
            <Button
              title={editing ? 'Save changes' : 'Save payment'}
              onPress={handleSave}
              loading={saving}
              fullWidth
            />
            {editing ? (
              <View style={[styles.dangerFooterWrap, { borderTopColor: colors.hairline }]}>
                <Button
                  title="Delete payment"
                  variant="danger"
                  size="sm"
                  leftElement={<Trash2 size={14} color={colors.expense} />}
                  onPress={async () => {
                    const ruleId = editing.id;
                    haptics.warning();
                    onClose();
                    await deleteRecurringRule(ruleId);
                  }}
                  fullWidth
                />
              </View>
            ) : null}
          </View>
        )
      }
    >
      {serviceCatalogOpen ? (
        <View style={styles.catalogGroups}>
          <Pressable
            onPress={() => {
              haptics.selection();
              setServiceCatalogOpen(false);
              setServiceQuery('');
            }}
            accessibilityRole="button"
            accessibilityLabel="Back to form"
            style={styles.catalogBackBtn}
          >
            <ArrowLeft size={16} color={colors.accent} strokeWidth={2.2} />
            <Text style={[TYPOGRAPHY.callout, { color: colors.accent, fontWeight: '600' }]}>
              Back to details
            </Text>
          </Pressable>

          <InputField
            placeholder="Search Netflix, Anghami, Shahid, ChatGPT..."
            value={serviceQuery}
            onChangeText={setServiceQuery}
            autoCorrect={false}
          />
          {filteredCatalogGroups.map((group) => (
            <View key={group.title} style={styles.catalogGroup}>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, fontWeight: '600' }]}>
                {group.title}
              </Text>
              <View style={styles.catalogGrid}>
                {group.items.map((service) => {
                  const selected = title.trim().toLowerCase() === service.toLowerCase();
                  return (
                    <Pressable
                      key={service}
                      onPress={() => {
                        haptics.selection();
                        setTitle(service);
                        setIsSubscription(true);
                        const subCat = categories.find((c) => !c.deletedAt && c.id === 'cat_subscriptions');
                        if (subCat) setCategoryId(subCat.id);
                        setFormError(null);
                        setServiceCatalogOpen(false);
                        setServiceQuery('');
                        setTimeout(() => amountRef.current?.focus(), 140);
                      }}
                      style={({ pressed }) => [
                        styles.catalogTile,
                        {
                          backgroundColor: selected
                            ? colors.accentSoft
                            : pressed
                              ? colors.surfacePressed
                              : colors.surfaceSubtle,
                          borderColor: selected ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <SubscriptionBrandBadge title={service} isSubscription size={40} />
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          {
                            color: selected ? colors.accent : colors.textPrimary,
                            fontWeight: selected ? '700' : '500',
                            textAlign: 'center',
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {service}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.sheetFields}>
          {/* Live Subscription / Bill Pass Preview */}
          <View
            style={[
              styles.previewPass,
              {
                backgroundColor: colors.surfaceSubtle,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={styles.previewPassTop}>
              <SubscriptionBrandBadge
                title={title}
                isSubscription={type === 'expense' && isSubscription}
                fallbackIcon={fallbackPreviewIcon}
                fallbackColor={previewCat?.color}
                size={46}
              />
              <View style={styles.previewCopy}>
                <Text
                  style={[
                    TYPOGRAPHY.headline,
                    {
                      color: title.trim() ? colors.textPrimary : colors.textTertiary,
                      fontWeight: '700',
                    },
                  ]}
                  numberOfLines={1}
                >
                  {title.trim() || emptyPlaceholderName}
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                  {freqLabel}
                  {type === 'expense' && isSubscription ? ' subscription' : ''}
                </Text>
              </View>
              <View style={styles.previewAmountRow}>
                <Text
                  style={[
                    TYPOGRAPHY.amountLg,
                    TABULAR_NUMS,
                    {
                      color:
                        previewAmountMinor === 0
                          ? colors.textTertiary
                          : type === 'income'
                            ? colors.income
                            : type === 'transfer'
                              ? colors.transfer
                              : colors.textPrimary,
                    },
                  ]}
                >
                  {previewAmountMinor > 0
                    ? formatMoney(
                        type === 'expense' ? -previewAmountMinor : previewAmountMinor,
                        previewCurrency,
                        { showSign: type === 'income', masked: hideBalances },
                      )
                    : formatMoney(0, previewCurrency, { masked: hideBalances })}
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginBottom: 2 }]}>
                  {freqSuffix}
                </Text>
              </View>
            </View>

            <View style={[styles.previewPassFooter, { borderTopColor: colors.hairline }]}>
              <View style={styles.previewMetaItem}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                  {type === 'transfer' ? 'From' : 'Account'}
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]} numberOfLines={1}>
                  {selectedAcc?.name ?? 'Select account'}
                </Text>
              </View>
              <View style={[styles.previewMetaItem, { alignItems: 'flex-end' }]}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                  Next due
                </Text>
                <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textPrimary, fontWeight: '600' }]}>
                  {previewNextDue ? formatShortDate(previewNextDue) : 'Not set'}
                </Text>
              </View>
            </View>
          </View>

          {formError ? (
            <View
              style={[
                styles.errorBanner,
                {
                  backgroundColor: colors.expenseSoft,
                  borderColor: colors.expense,
                },
              ]}
            >
              <Text style={[TYPOGRAPHY.caption, { color: colors.expense, fontWeight: '600' }]}>
                {formError}
              </Text>
            </View>
          ) : null}

          <SegmentedControl
            options={TYPE_OPTIONS}
            value={type}
            onChange={setType}
            size="sm"
          />

          {/* Popular Service Catalog Launcher (new expenses) */}
          {!editing && type === 'expense' ? (
            <Pressable
              onPress={() => {
                haptics.selection();
                setServiceCatalogOpen(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="Browse popular services"
              style={({ pressed }) => [
                styles.catalogLauncher,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={styles.catalogPreviewIcons}>
                {CATALOG_PREVIEW_SERVICES.map((svc, idx) => (
                  <View
                    key={svc}
                    style={[
                      styles.catalogMiniIcon,
                      { marginLeft: idx === 0 ? 0 : -8, borderColor: colors.surfaceSubtle },
                    ]}
                  >
                    <SubscriptionBrandBadge title={svc} isSubscription size={26} />
                  </View>
                ))}
              </View>
              <View style={styles.ruleCopy}>
                <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                  Pick a popular service
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  60+ services grouped by type
                </Text>
              </View>
              <ChevronRight size={17} color={colors.textTertiary} />
            </Pressable>
          ) : null}

          {/* Details */}
          <View style={styles.flatSection}>
            <InputField
              label="Name"
              value={title}
              onChangeText={(t) => {
                setTitle(t);
                if (formError) setFormError(null);
              }}
              placeholder="ChatGPT, Rent, Internet, Salary"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => amountRef.current?.focus()}
            />

            <InputField
              ref={amountRef}
              label={`Amount (${previewCurrency})`}
              value={amountInput}
              onChangeText={(t) => {
                setAmountInput(t);
                if (formError) setFormError(null);
              }}
              keyboardType="decimal-pad"
              placeholder="20.00"
              returnKeyType="done"
            />
          </View>

          <Divider />

          {/* Account & Category */}
          <View style={styles.flatSection}>
            <View style={styles.fieldGroup}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                {type === 'transfer' ? 'From account' : 'Account'}
              </Text>
              <View style={[styles.groupedList, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                {activeAccounts.map((acc, idx) => {
                  const selected = accountId === acc.id;
                  return (
                    <React.Fragment key={acc.id}>
                      <Pressable
                        onPress={() => {
                          haptics.selection();
                          setAccountId(acc.id);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        style={({ pressed }) => [
                          styles.accountSelectRow,
                          pressed && { backgroundColor: colors.surfacePressed },
                        ]}
                      >
                        <Text
                          style={[
                            TYPOGRAPHY.callout,
                            {
                              color: selected ? colors.accent : colors.textPrimary,
                              fontWeight: selected ? '700' : '500',
                              flex: 1,
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {acc.name}
                        </Text>
                        <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
                          {acc.currencyCode}
                        </Text>
                        {selected ? <Check size={16} color={colors.accent} strokeWidth={2.5} /> : null}
                      </Pressable>
                      {idx < activeAccounts.length - 1 ? <Divider inset={14} /> : null}
                    </React.Fragment>
                  );
                })}
              </View>
            </View>

            {type === 'transfer' ? (
              <View style={styles.fieldGroup}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                  Destination account
                </Text>
                <View style={[styles.groupedList, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                  {destinationAccounts.map((acc, idx) => {
                    const selected = toAccountId === acc.id;
                    return (
                      <React.Fragment key={acc.id}>
                        <Pressable
                          onPress={() => {
                            haptics.selection();
                            setToAccountId(acc.id);
                          }}
                          accessibilityRole="radio"
                          accessibilityState={{ selected }}
                          style={({ pressed }) => [
                            styles.accountSelectRow,
                            pressed && { backgroundColor: colors.surfacePressed },
                          ]}
                        >
                          <Text
                            style={[
                              TYPOGRAPHY.callout,
                              {
                                color: selected ? colors.accent : colors.textPrimary,
                                fontWeight: selected ? '700' : '500',
                                flex: 1,
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {acc.name}
                          </Text>
                          <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
                            {acc.currencyCode}
                          </Text>
                          {selected ? <Check size={16} color={colors.accent} strokeWidth={2.5} /> : null}
                        </Pressable>
                        {idx < destinationAccounts.length - 1 ? <Divider inset={14} /> : null}
                      </React.Fragment>
                    );
                  })}
                </View>
              </View>
            ) : (
              <CategorySelectField
                label="Category"
                kind={type === 'income' ? 'income' : 'expense'}
                selectedId={categoryId}
                onSelect={setCategoryId}
              />
            )}
          </View>

          <Divider />

          {/* Schedule */}
          <View style={styles.flatSection}>
            <View style={styles.fieldGroup}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                Repeats
              </Text>
              <View style={styles.freqGrid}>
                {FREQUENCY_OPTIONS.map((opt) => {
                  const selected = frequency === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => {
                        haptics.selection();
                        setFrequency(opt.value);
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      style={({ pressed }) => [
                        styles.freqCell,
                        {
                          backgroundColor: selected
                            ? colors.accentSoft
                            : pressed
                              ? colors.surfacePressed
                              : colors.surfaceSubtle,
                          borderColor: selected ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          {
                            color: selected ? colors.accent : colors.textPrimary,
                            fontWeight: selected ? '700' : '500',
                          },
                        ]}
                      >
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
                label="Repeat every (days)"
                value={customDays}
                onChangeText={(t) => setCustomDays(t.replace(/\D/g, '').slice(0, 3))}
                keyboardType="number-pad"
                placeholder="30"
                returnKeyType="done"
              />
            ) : null}

            <CalendarDateField
              label="Start date"
              value={startDate}
              onChange={(d) => {
                setStartDate(d);
                if (endDate && d > endDate) setEndDate('');
                if (formError) setFormError(null);
              }}
              maxToday={false}
              showShortcuts={false}
            />
          </View>

          <Divider />

          {/* Optional settings expandable card */}
          <View style={[styles.groupedList, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
            <Pressable
              onPress={() => {
                haptics.selection();
                setMoreOptionsOpen((prev) => !prev);
              }}
              accessibilityRole="button"
              accessibilityState={{ expanded: moreOptionsOpen }}
              style={({ pressed }) => [
                styles.moreOptionsCardHeader,
                pressed && { backgroundColor: colors.surfacePressed },
              ]}
            >
              <View style={styles.ruleCopy}>
                <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                  Optional settings
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  End date, reminder days, notes
                </Text>
              </View>
              <ChevronRight
                size={16}
                color={colors.textTertiary}
                style={{ transform: [{ rotate: moreOptionsOpen ? '90deg' : '0deg' }] }}
              />
            </Pressable>

            {moreOptionsOpen ? (
              <View style={[styles.moreOptionsBody, { borderTopColor: colors.hairline }]}>
                <CalendarDateField
                  label="End date (optional)"
                  value={endDate}
                  onChange={(d) => {
                    setEndDate(d);
                    if (formError) setFormError(null);
                  }}
                  maxToday={false}
                  minDate={startDate}
                  placeholder="No end date"
                  clearable
                  showShortcuts={false}
                />

                <InputField
                  ref={reminderDaysRef}
                  label="Remind days before"
                  value={reminderDays}
                  onChangeText={(t) => setReminderDays(t.replace(/\D/g, '').slice(0, 2))}
                  keyboardType="number-pad"
                  placeholder="2"
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => notesRef.current?.focus()}
                />

                {type === 'expense' ? (
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setIsSubscription((prev) => !prev);
                    }}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: isSubscription }}
                    accessibilityLabel="Mark as subscription"
                    style={({ pressed }) => [
                      styles.toggleRow,
                      {
                        backgroundColor: pressed ? colors.surfacePressed : colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <View style={styles.toggleCopy}>
                      <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                        Mark as subscription
                      </Text>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                        Include in subscription cost insights
                      </Text>
                    </View>
                    <AccentSwitch value={isSubscription} interactive={false} />
                  </Pressable>
                ) : null}

                <InputField
                  ref={notesRef}
                  label="Notes (optional)"
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="Billing details or account note"
                  returnKeyType="done"
                />
              </View>
            ) : null}
          </View>
        </View>
      )}
    </BottomSheet>
  );
});

const styles = StyleSheet.create({
  ruleCopy: { flex: 1, gap: 2 },
  footerStack: { gap: SPACING.sm },
  dangerFooterWrap: {
    paddingTop: SPACING.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sheetFields: { gap: SPACING.md, paddingBottom: SPACING.sm },
  previewPass: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  previewPassTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  previewAmountRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
    flexShrink: 0,
  },
  previewPassFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  previewMetaItem: {
    flex: 1,
    gap: 1,
  },
  previewCopy: {
    flex: 1,
    gap: 2,
  },
  errorBanner: {
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 10,
  },
  flatSection: {
    gap: SPACING.sm,
  },
  catalogLauncher: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 11,
    borderRadius: RADII.lg,
    borderWidth: 1,
  },
  catalogPreviewIcons: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  catalogMiniIcon: {
    borderRadius: 9,
    borderWidth: 2,
    overflow: 'hidden',
  },
  catalogBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  groupedList: {
    borderRadius: RADII.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  accountSelectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  freqGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 8,
  },
  freqCell: {
    width: '31.5%',
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreOptionsCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  moreOptionsBody: {
    paddingHorizontal: 14,
    paddingTop: SPACING.sm,
    paddingBottom: 14,
    gap: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  catalogGroups: {
    gap: SPACING.lg,
    paddingBottom: SPACING.md,
  },
  catalogGroup: {
    gap: SPACING.xs,
  },
  catalogGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  catalogTile: {
    width: '31%',
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 7,
  },
  fieldGroup: {
    gap: 8,
  },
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
