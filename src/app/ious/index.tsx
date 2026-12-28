import React, { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react-native';
import { Text, TextInput } from '@/components/Typography';
import {
  HeaderAddButton,
  ResponsiveHeader,
  useDesktopContentStyle,
} from '@/components/web/DesktopPage';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  CloudPullToRefresh,
  ConfirmDialog,
  CurrencyPickerDialog,
  EmptyState,
  InputField,
  SwipeTabPager,
} from '@/components/ui';
import { getElevation, RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { IouDirection, IouPerson } from '@/types/domain';
import {
  computeGlobalIouSummary,
  computePersonSummaries,
  getInitials,
  IOU_AVATAR_COLORS,
} from '@/services/ious/engine';
import { getCurrencyInfo } from '@/utils/currencies';
import { formatMoney, parseAmountToMinor } from '@/utils/money';
import { haptics } from '@/utils/haptics';
import { openScreen } from '@/utils/openScreen';
import { showAlert } from '@/utils/alert';

type FilterTab = 'all' | 'owed_to_me' | 'i_owe' | 'people';

const FILTER_OPTIONS: readonly { value: FilterTab; label: string }[] = [
  { value: 'all', label: 'Open' },
  { value: 'owed_to_me', label: 'Owed' },
  { value: 'i_owe', label: 'You Owe' },
  { value: 'people', label: 'People' },
];

export default function IousHubScreen() {
  const { colors, isDark } = useTheme();
  const desktopStyle = useDesktopContentStyle();

  const accounts = useFinanceStore((s) => s.accounts);
  const settings = useFinanceStore((s) => s.settings);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const iouPeople = useFinanceStore((s) => s.iouPeople);
  const iouItems = useFinanceStore((s) => s.iouItems);
  const addIouPerson = useFinanceStore((s) => s.addIouPerson);
  const updateIouPerson = useFinanceStore((s) => s.updateIouPerson);
  const deleteIouPerson = useFinanceStore((s) => s.deleteIouPerson);
  const addStandaloneIou = useFinanceStore((s) => s.addStandaloneIou);
  const showToast = useFinanceStore((s) => s.showToast);

  const [filter, setFilter] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);

  // People Manager state (inline create + edit sheet)
  const [quickPersonName, setQuickPersonName] = useState('');
  const [quickPersonColor, setQuickPersonColor] = useState<string>(IOU_AVATAR_COLORS[0]);
  const [creatingPerson, setCreatingPerson] = useState(false);
  const [editingPerson, setEditingPerson] = useState<IouPerson | null>(null);
  const [editNameInput, setEditNameInput] = useState('');
  const [editColorInput, setEditColorInput] = useState<string>(IOU_AVATAR_COLORS[0]);
  const [deleteTarget, setDeleteTarget] = useState<{ person: IouPerson; openCount: number } | null>(null);
  const [deletingPerson, setDeletingPerson] = useState(false);

  // Record IOU form state
  const [direction, setDirection] = useState<IouDirection>('owed_to_me');
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [addingNewPerson, setAddingNewPerson] = useState(false);
  const [newPersonInput, setNewPersonInput] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [currencyCode, setCurrencyCode] = useState(settings.baseCurrency);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [saving, setSaving] = useState(false);

  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.deletedAt && !a.isArchived),
    [accounts],
  );
  const activePeople = useMemo(
    () => iouPeople.filter((p) => !p.deletedAt && !p.isArchived),
    [iouPeople],
  );

  const globalSummary = useMemo(
    () => computeGlobalIouSummary(iouItems, settings.baseCurrency, exchangeRates),
    [iouItems, settings.baseCurrency, exchangeRates],
  );

  const personSummaries = useMemo(
    () => computePersonSummaries(activePeople, iouItems),
    [activePeople, iouItems],
  );

  const getSummariesForTab = (tabFilter: FilterTab) => {
    const q = searchQuery.trim().toLowerCase();
    return personSummaries.filter((ps) => {
      if (q && !ps.person.name.toLowerCase().includes(q)) return false;
      if (tabFilter === 'people') return true;
      if (tabFilter === 'all') return ps.openItemCount > 0;
      if (tabFilter === 'owed_to_me') {
        return ps.balancesByCurrency.some((b) => b.netMinor > 0);
      }
      return ps.balancesByCurrency.some((b) => b.netMinor < 0);
    });
  };

  const handleQuickCreatePerson = async () => {
    const trimmed = quickPersonName.trim();
    if (!trimmed || creatingPerson) return;
    setCreatingPerson(true);
    try {
      const existing = iouPeople.find(
        (p) => !p.deletedAt && p.name.toLowerCase() === trimmed.toLowerCase(),
      );
      if (existing) {
        if (existing.isArchived) {
          await updateIouPerson(existing.id, { isArchived: false, avatarColor: quickPersonColor });
          showToast(`Restored ${existing.name}`);
        } else {
          showAlert('Already Exists', `${existing.name} is already in your people list.`);
        }
      } else {
        await addIouPerson(trimmed, null, quickPersonColor);
        haptics.success();
        showToast(`Added ${trimmed}`);
      }
      setQuickPersonName('');
      const nextIdx = (IOU_AVATAR_COLORS.indexOf(quickPersonColor) + 1) % IOU_AVATAR_COLORS.length;
      setQuickPersonColor(IOU_AVATAR_COLORS[nextIdx]);
    } catch (err) {
      showAlert('Could Not Add', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setCreatingPerson(false);
    }
  };

  const openEditPersonSheet = (person: IouPerson) => {
    haptics.selection();
    setEditingPerson(person);
    setEditNameInput(person.name);
    setEditColorInput(person.avatarColor);
  };

  const handleSaveEditPerson = async () => {
    if (!editingPerson) return;
    const trimmed = editNameInput.trim();
    if (!trimmed) {
      showAlert('Name Required', 'Please enter a name.');
      return;
    }
    await updateIouPerson(editingPerson.id, {
      name: trimmed,
      avatarColor: editColorInput,
    });
    haptics.success();
    setEditingPerson(null);
    showToast('Person updated');
  };

  const handleDeletePerson = (person: IouPerson, openCount: number) => {
    haptics.selection();
    setDeleteTarget({ person, openCount });
  };

  const confirmDeletePerson = async () => {
    if (!deleteTarget || deletingPerson) return;
    setDeletingPerson(true);
    try {
      await deleteIouPerson(deleteTarget.person.id, { force: deleteTarget.openCount > 0 });
      haptics.success();
      showToast(`Deleted ${deleteTarget.person.name}`);
      setDeleteTarget(null);
    } catch (err) {
      showAlert('Could Not Delete', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setDeletingPerson(false);
    }
  };

  const openCreateSheet = () => {
    haptics.selection();
    setDirection('owed_to_me');
    setSelectedPersonId(activePeople[0]?.id ?? null);
    setAddingNewPerson(activePeople.length === 0);
    setNewPersonInput('');
    setAmountInput('');
    setCurrencyCode(settings.baseCurrency);
    setSelectedAccountId(null);
    setNoteInput('');
    setSheetOpen(true);
  };

  const matchingWallets = useMemo(
    () =>
      activeAccounts.filter(
        (a) => a.currencyCode.toUpperCase() === currencyCode.toUpperCase(),
      ),
    [activeAccounts, currencyCode],
  );

  const parsedAmountMinor = useMemo(
    () => parseAmountToMinor(amountInput, currencyCode) ?? 0,
    [amountInput, currencyCode],
  );

  const selectedPerson = useMemo(
    () => activePeople.find((p) => p.id === selectedPersonId) ?? null,
    [activePeople, selectedPersonId],
  );

  const selectedWallet = useMemo(
    () => matchingWallets.find((a) => a.id === selectedAccountId) ?? null,
    [matchingWallets, selectedAccountId],
  );

  const handleSaveStandaloneIou = async () => {
    if (saving) return;
    if (!parsedAmountMinor || parsedAmountMinor <= 0) {
      showAlert('Invalid Amount', 'Please enter an amount greater than zero.');
      return;
    }

    setSaving(true);
    try {
      let personId = addingNewPerson ? null : selectedPersonId;
      if (!personId && newPersonInput.trim()) {
        const trimmed = newPersonInput.trim();
        const existing = iouPeople.find(
          (p) => !p.deletedAt && p.name.toLowerCase() === trimmed.toLowerCase(),
        );
        if (existing) {
          if (existing.isArchived) {
            await updateIouPerson(existing.id, { isArchived: false });
          }
          personId = existing.id;
        } else {
          const created = await addIouPerson(trimmed);
          personId = created.id;
        }
      }
      if (!personId) {
        showAlert('Choose a Person', 'Select an existing friend or enter a new name.');
        setSaving(false);
        return;
      }

      await addStandaloneIou({
        personId,
        direction,
        amountMinor: parsedAmountMinor,
        currencyCode,
        accountId: selectedAccountId,
        note: noteInput.trim() || null,
      });
      haptics.success();
      setSheetOpen(false);
    } catch (err) {
      showAlert('Could Not Save', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const masked = settings.hideBalances;
  const totalGrossBase = globalSummary.owedToMeBaseMinor + globalSummary.iOweBaseMinor;
  const owedRatioPct =
    totalGrossBase > 0 ? (globalSummary.owedToMeBaseMinor / totalGrossBase) * 100 : 50;
  const currencyInfo = getCurrencyInfo(currencyCode);
  const previewName = addingNewPerson
    ? newPersonInput.trim() || 'Friend'
    : selectedPerson?.name ?? 'Friend';

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
      edges={['top']}
    >
      <ResponsiveHeader
        title="Shared & Splits"
        right={<HeaderAddButton onPress={openCreateSheet} label="Add Entry" />}
      />

      <CloudPullToRefresh>
        {({ scrollProps }) => (
          <ScrollView
            {...scrollProps}
            contentContainerStyle={[styles.content, desktopStyle]}
            showsVerticalScrollIndicator={false}
          >
            {/* Hero Shared Balance Card */}
            <Card style={[styles.heroCard, getElevation(1, isDark)]}>
              <View style={styles.heroTopRow}>
                <View style={{ gap: 2 }}>
                  <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
                    SHARED BALANCE
                  </Text>
                  <Text
                    style={[
                      TYPOGRAPHY.display,
                      TABULAR_NUMS,
                      {
                        color:
                          globalSummary.netBaseMinor > 0
                            ? colors.accent
                            : globalSummary.netBaseMinor < 0
                              ? colors.expense
                              : colors.textPrimary,
                      },
                    ]}
                  >
                    {masked
                      ? '••••'
                      : globalSummary.totalOpenItems === 0
                        ? formatMoney(0, settings.baseCurrency)
                        : `${globalSummary.netBaseMinor >= 0 ? '+' : '-'}${formatMoney(
                            Math.abs(globalSummary.netBaseMinor),
                            settings.baseCurrency,
                          )}`}
                  </Text>
                </View>
                <Badge
                  label={
                    globalSummary.totalOpenItems === 0
                      ? 'All settled'
                      : `${globalSummary.activePeopleCount} ${
                          globalSummary.activePeopleCount === 1 ? 'person' : 'people'
                        }`
                  }
                  tone={globalSummary.totalOpenItems === 0 ? 'neutral' : 'accent'}
                />
              </View>

              {/* Proportional Bar */}
              {totalGrossBase > 0 && (
                <View style={[styles.barTrack, { backgroundColor: colors.surfaceSubtle }]}>
                  {globalSummary.owedToMeBaseMinor > 0 && (
                    <View
                      style={[
                        styles.barFill,
                        { width: `${owedRatioPct}%`, backgroundColor: colors.accent },
                      ]}
                    />
                  )}
                  {globalSummary.iOweBaseMinor > 0 && (
                    <View
                      style={[
                        styles.barFill,
                        { width: `${100 - owedRatioPct}%`, backgroundColor: colors.expense },
                      ]}
                    />
                  )}
                </View>
              )}

              {/* Dual Metric Tiles */}
              <View style={styles.metricTiles}>
                <View
                  style={[
                    styles.metricTile,
                    { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.metricTileHead}>
                    <ArrowDownLeft size={14} color={colors.accent} />
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      Owed to you
                    </Text>
                  </View>
                  <Text
                    style={[
                      TYPOGRAPHY.amountLg,
                      TABULAR_NUMS,
                      { color: colors.accent },
                    ]}
                  >
                    {masked
                      ? '••••'
                      : formatMoney(globalSummary.owedToMeBaseMinor, settings.baseCurrency)}
                  </Text>
                </View>

                <View
                  style={[
                    styles.metricTile,
                    { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.metricTileHead}>
                    <ArrowUpRight size={14} color={colors.expense} />
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      You owe
                    </Text>
                  </View>
                  <Text
                    style={[
                      TYPOGRAPHY.amountLg,
                      TABULAR_NUMS,
                      { color: colors.expense },
                    ]}
                  >
                    {masked
                      ? '••••'
                      : formatMoney(globalSummary.iOweBaseMinor, settings.baseCurrency)}
                  </Text>
                </View>
              </View>

              {/* Multi-currency pills */}
              {globalSummary.byCurrency.length > 1 && !masked && (
                <View style={[styles.multiCurrencyRow, { borderTopColor: colors.hairline }]}>
                  {globalSummary.byCurrency.map((c) => (
                    <View
                      key={c.currencyCode}
                      style={[
                        styles.currencyPill,
                        { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                      ]}
                    >
                      <Text
                        style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}
                      >
                        {c.currencyCode}:{' '}
                        <Text
                          style={{
                            color: c.netMinor >= 0 ? colors.accent : colors.expense,
                            fontWeight: '700',
                          }}
                        >
                          {c.netMinor >= 0 ? '+' : '-'}
                          {formatMoney(Math.abs(c.netMinor), c.currencyCode)}
                        </Text>
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </Card>

            {/* Swipeable Filter Tabs: Open | Owed | You Owe | People */}
            <SwipeTabPager
              options={FILTER_OPTIONS}
              value={filter}
              onChange={setFilter}
              compactTabs
              renderBelowTabBar={
                activePeople.length >= 4 ? (
                  <View
                    style={[
                      styles.searchBox,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <Search size={16} color={colors.textTertiary} />
                    <TextInput
                      value={searchQuery}
                      onChangeText={setSearchQuery}
                      placeholder="Search people..."
                      placeholderTextColor={colors.textTertiary}
                      style={[
                        TYPOGRAPHY.body,
                        { flex: 1, color: colors.textPrimary, paddingVertical: 0 },
                        Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
                      ]}
                    />
                    {searchQuery.length > 0 && (
                      <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                        <X size={15} color={colors.textTertiary} />
                      </Pressable>
                    )}
                  </View>
                ) : null
              }
              renderPage={(tabFilter) => {
                const tabSummaries = getSummariesForTab(tabFilter);
                return (
                  <View style={{ gap: SPACING.md }}>
                    {/* Inline Add Person Card (visible on People tab) */}
                    {tabFilter === 'people' && (
                      <Card style={[styles.addPersonCard, getElevation(1, isDark)]}>
                        <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
                          ADD A PERSON
                        </Text>
                        <View style={styles.addPersonInputRow}>
                          <View
                            style={[
                              styles.addPersonBox,
                              { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                            ]}
                          >
                            <UserPlus size={16} color={colors.textTertiary} />
                            <TextInput
                              value={quickPersonName}
                              onChangeText={setQuickPersonName}
                              placeholder="Friend's name…"
                              placeholderTextColor={colors.textTertiary}
                              returnKeyType="done"
                              onSubmitEditing={() => void handleQuickCreatePerson()}
                              style={[
                                TYPOGRAPHY.body,
                                { flex: 1, color: colors.textPrimary, paddingVertical: 0 },
                                Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
                              ]}
                            />
                          </View>
                          <Pressable
                            onPress={() => void handleQuickCreatePerson()}
                            disabled={!quickPersonName.trim() || creatingPerson}
                            accessibilityRole="button"
                            accessibilityLabel="Create person"
                            style={[
                              styles.createPersonBtn,
                              {
                                backgroundColor: quickPersonName.trim()
                                  ? colors.accent
                                  : colors.surfaceSubtle,
                              },
                            ]}
                          >
                            <Plus
                              size={16}
                              color={quickPersonName.trim() ? '#FFFFFF' : colors.textTertiary}
                              strokeWidth={2.5}
                            />
                            <Text
                              style={[
                                TYPOGRAPHY.caption,
                                {
                                  color: quickPersonName.trim() ? '#FFFFFF' : colors.textTertiary,
                                  fontWeight: '700',
                                },
                              ]}
                            >
                              Add
                            </Text>
                          </Pressable>
                        </View>

                        <View style={styles.colorDotsRow}>
                          {IOU_AVATAR_COLORS.map((hex) => {
                            const selected = quickPersonColor === hex;
                            return (
                              <Pressable
                                key={hex}
                                onPress={() => {
                                  haptics.selection();
                                  setQuickPersonColor(hex);
                                }}
                                accessibilityLabel={`Select color ${hex}`}
                                style={[
                                  styles.colorDot,
                                  {
                                    backgroundColor: hex,
                                    borderWidth: selected ? 2.5 : 0,
                                    borderColor: colors.textPrimary,
                                    transform: [{ scale: selected ? 1.12 : 1 }],
                                  },
                                ]}
                              />
                            );
                          })}
                        </View>
                      </Card>
                    )}

                    {/* People List */}
                    {tabSummaries.length === 0 ? (
                      <EmptyState
                        icon="users"
                        title={
                          searchQuery.trim()
                            ? `No matches for "${searchQuery.trim()}"`
                            : tabFilter === 'people'
                              ? 'No people added yet'
                              : 'All settled up'
                        }
                        description={
                          tabFilter === 'people'
                            ? 'Add friends above so you can quickly split bills or track shared balances.'
                            : 'Tap Split when logging any expense, or record a shared balance here.'
                        }
                        actionLabel={tabFilter === 'people' || searchQuery.trim() ? undefined : 'Add Entry'}
                        onAction={tabFilter === 'people' || searchQuery.trim() ? undefined : openCreateSheet}
                      />
                    ) : (
                      <View style={styles.list}>
                        {tabSummaries.map((ps) => {
                          const primaryBal = ps.balancesByCurrency[0];
                          const extraCurrencies = ps.balancesByCurrency.slice(1);
                          return (
                            <Pressable
                              key={ps.person.id}
                              onPress={() => {
                                haptics.selection();
                                openScreen(`/ious/${ps.person.id}` as never);
                              }}
                              style={({ pressed }) => [
                                styles.personCard,
                                getElevation(1, isDark),
                                {
                                  backgroundColor: pressed ? colors.surfacePressed : colors.surface,
                                  borderColor: colors.border,
                                },
                              ]}
                            >
                              <View
                                style={[styles.avatar, { backgroundColor: ps.person.avatarColor }]}
                              >
                                <Text style={styles.avatarText}>{getInitials(ps.person.name)}</Text>
                              </View>
                              <View style={styles.personCopy}>
                                <View style={styles.personNameRow}>
                                  <Text
                                    style={[
                                      TYPOGRAPHY.bodyMedium,
                                      { color: colors.textPrimary, fontWeight: '700' },
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {ps.person.name}
                                  </Text>
                                  {ps.offsettableCurrencies.length > 0 && (
                                    <Badge label="Can cancel out" tone="accent" />
                                  )}
                                </View>
                                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                                  {ps.openItemCount === 0
                                    ? ps.totalItemCount === 0
                                      ? 'No shared balances yet'
                                      : 'All settled up'
                                    : `${ps.openItemCount} open ${ps.openItemCount === 1 ? 'item' : 'items'}`}
                                  {extraCurrencies.length > 0 && !masked
                                    ? ` · +${extraCurrencies.length} ${
                                        extraCurrencies.length === 1 ? 'currency' : 'currencies'
                                      }`
                                    : ''}
                                </Text>
                              </View>
                              <View style={styles.personRight}>
                                {primaryBal ? (
                                  <>
                                    <Text
                                      style={[
                                        TYPOGRAPHY.bodyMedium,
                                        TABULAR_NUMS,
                                        {
                                          color:
                                            primaryBal.netMinor >= 0 ? colors.accent : colors.expense,
                                          fontWeight: '700',
                                        },
                                      ]}
                                    >
                                      {masked
                                        ? '••••'
                                        : `${primaryBal.netMinor >= 0 ? '+' : '-'}${formatMoney(
                                            Math.abs(primaryBal.netMinor),
                                            primaryBal.currencyCode,
                                          )}`}
                                    </Text>
                                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                                      {primaryBal.netMinor >= 0 ? 'owes you' : 'you owe'}
                                    </Text>
                                  </>
                                ) : (
                                  <Badge
                                    label={ps.totalItemCount === 0 ? 'Ready' : 'Settled'}
                                    tone="neutral"
                                  />
                                )}
                              </View>
                              {tabFilter === 'people' ? (
                                <View style={styles.personManageActions}>
                                  <Pressable
                                    onPress={(e) => {
                                      e.stopPropagation();
                                      openEditPersonSheet(ps.person);
                                    }}
                                    accessibilityLabel={`Edit ${ps.person.name}`}
                                    hitSlop={6}
                                    style={[
                                      styles.iconActionBtn,
                                      { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                                    ]}
                                  >
                                    <Pencil size={14} color={colors.textSecondary} />
                                  </Pressable>
                                  <Pressable
                                    onPress={(e) => {
                                      e.stopPropagation();
                                      handleDeletePerson(ps.person, ps.openItemCount);
                                    }}
                                    accessibilityLabel={`Delete ${ps.person.name}`}
                                    hitSlop={6}
                                    style={[
                                      styles.iconActionBtn,
                                      { backgroundColor: colors.expenseSoft, borderColor: colors.expense },
                                    ]}
                                  >
                                    <Trash2 size={14} color={colors.expense} />
                                  </Pressable>
                                </View>
                              ) : (
                                <ChevronRight size={17} color={colors.textTertiary} />
                              )}
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
                  </View>
                );
              }}
            />
          </ScrollView>
        )}
      </CloudPullToRefresh>

      {/* Redesigned Record IOU BottomSheet */}
      <BottomSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Add Shared Balance"
        subtitle="Track cash lent or borrowed without affecting spending budgets"
        maxHeightPct={0.9}
        stickyFooter
        footer={
          <View style={styles.sheetFooter}>
            {parsedAmountMinor > 0 && (
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.textSecondary, textAlign: 'center' },
                ]}
                numberOfLines={2}
              >
                {direction === 'owed_to_me'
                  ? `${previewName} will owe you ${formatMoney(parsedAmountMinor, currencyCode)}`
                  : `You will owe ${previewName} ${formatMoney(parsedAmountMinor, currencyCode)}`}
                {selectedWallet
                  ? ` · ${selectedWallet.name} ${direction === 'owed_to_me' ? '-' : '+'}${formatMoney(
                      parsedAmountMinor,
                      currencyCode,
                    )}`
                  : ' · Wallet unchanged'}
              </Text>
            )}
            <Button
              title={saving ? 'Saving...' : 'Save IOU'}
              onPress={() => void handleSaveStandaloneIou()}
              disabled={saving || parsedAmountMinor <= 0}
            />
          </View>
        }
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.sheetBody}
        >
          {/* Direction Selector Cards */}
          <View style={styles.directionRow}>
            <Pressable
              onPress={() => {
                haptics.selection();
                setDirection('owed_to_me');
              }}
              style={[
                styles.directionCard,
                {
                  backgroundColor:
                    direction === 'owed_to_me' ? colors.accentSoft : colors.surfaceSubtle,
                  borderColor: direction === 'owed_to_me' ? colors.accent : colors.border,
                },
              ]}
            >
              <ArrowDownLeft
                size={18}
                color={direction === 'owed_to_me' ? colors.accent : colors.textSecondary}
              />
              <Text
                style={[
                  TYPOGRAPHY.bodyMedium,
                  {
                    color: direction === 'owed_to_me' ? colors.accent : colors.textPrimary,
                    fontWeight: '700',
                  },
                ]}
              >
                They owe me
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontSize: 11 }]}>
                I lent or paid for them
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                haptics.selection();
                setDirection('i_owe');
              }}
              style={[
                styles.directionCard,
                {
                  backgroundColor:
                    direction === 'i_owe' ? colors.expenseSoft : colors.surfaceSubtle,
                  borderColor: direction === 'i_owe' ? colors.expense : colors.border,
                },
              ]}
            >
              <ArrowUpRight
                size={18}
                color={direction === 'i_owe' ? colors.expense : colors.textSecondary}
              />
              <Text
                style={[
                  TYPOGRAPHY.bodyMedium,
                  {
                    color: direction === 'i_owe' ? colors.expense : colors.textPrimary,
                    fontWeight: '700',
                  },
                ]}
              >
                I owe them
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontSize: 11 }]}>
                I borrowed from them
              </Text>
            </Pressable>
          </View>

          {/* Hero Amount & Currency Stage */}
          <View
            style={[
              styles.amountStage,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
            ]}
          >
            <Pressable
              onPress={() => {
                haptics.selection();
                setCurrencyPickerOpen(true);
              }}
              style={[
                styles.currencyTrigger,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '700' }]}>
                {currencyCode}
              </Text>
              <ChevronDown size={13} color={colors.textSecondary} />
            </Pressable>

            <View style={styles.amountInputRow}>
              <Text
                style={[
                  TYPOGRAPHY.title,
                  { color: colors.textTertiary, fontWeight: '700', fontSize: 26 },
                ]}
              >
                {currencyInfo.symbol}
              </Text>
              <TextInput
                value={amountInput}
                onChangeText={setAmountInput}
                placeholder="0.00"
                placeholderTextColor={colors.textTertiary}
                keyboardType="decimal-pad"
                style={[
                  TYPOGRAPHY.hero,
                  TABULAR_NUMS,
                  styles.heroAmountInput,
                  { color: colors.textPrimary },
                  Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
                ]}
              />
            </View>
          </View>

          {/* Person Selector */}
          <View style={styles.fieldGroup}>
            <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>PERSON</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              <Pressable
                onPress={() => {
                  haptics.selection();
                  setAddingNewPerson(true);
                  setSelectedPersonId(null);
                }}
                style={[
                  styles.selectChip,
                  {
                    backgroundColor: addingNewPerson ? colors.accentSoft : colors.surfaceSubtle,
                    borderColor: addingNewPerson ? colors.accent : colors.border,
                  },
                ]}
              >
                <Plus
                  size={13}
                  color={addingNewPerson ? colors.accent : colors.textSecondary}
                />
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    {
                      color: addingNewPerson ? colors.accent : colors.textPrimary,
                      fontWeight: '600',
                    },
                  ]}
                >
                  New person
                </Text>
              </Pressable>

              {activePeople.map((p) => {
                const active = !addingNewPerson && selectedPersonId === p.id;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => {
                      haptics.selection();
                      setAddingNewPerson(false);
                      setSelectedPersonId(p.id);
                    }}
                    style={[
                      styles.selectChip,
                      {
                        backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                        borderColor: active ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <View style={[styles.avatarXs, { backgroundColor: p.avatarColor }]}>
                      <Text style={styles.avatarXsText}>{getInitials(p.name)}</Text>
                    </View>
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        { color: active ? colors.accent : colors.textPrimary, fontWeight: '600' },
                      ]}
                    >
                      {p.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {addingNewPerson && (
              <View
                style={[
                  styles.inlineInputBox,
                  { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                ]}
              >
                <UserPlus size={16} color={colors.textTertiary} />
                <TextInput
                  value={newPersonInput}
                  onChangeText={setNewPersonInput}
                  placeholder="Enter friend's name (e.g. Alex)..."
                  placeholderTextColor={colors.textTertiary}
                  style={[
                    TYPOGRAPHY.body,
                    { flex: 1, color: colors.textPrimary },
                    Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
                  ]}
                />
              </View>
            )}
          </View>

          {/* Optional Wallet Adjustment */}
          <View style={styles.fieldGroup}>
            <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
              ADJUST WALLET BALANCE (OPTIONAL)
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              <Pressable
                onPress={() => {
                  haptics.selection();
                  setSelectedAccountId(null);
                }}
                style={[
                  styles.selectChip,
                  {
                    backgroundColor:
                      selectedAccountId === null ? colors.accentSoft : colors.surfaceSubtle,
                    borderColor: selectedAccountId === null ? colors.accent : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    {
                      color: selectedAccountId === null ? colors.accent : colors.textPrimary,
                      fontWeight: '600',
                    },
                  ]}
                >
                  Track only
                </Text>
              </Pressable>
              {matchingWallets.map((acc) => {
                const active = selectedAccountId === acc.id;
                return (
                  <Pressable
                    key={acc.id}
                    onPress={() => {
                      haptics.selection();
                      setSelectedAccountId(acc.id);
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
          </View>

          <InputField
            label="Note (optional)"
            value={noteInput}
            onChangeText={setNoteInput}
            placeholder="e.g. Pizza night, Cash loan, Concert tickets..."
          />
        </ScrollView>
      </BottomSheet>

      <CurrencyPickerDialog
        visible={currencyPickerOpen}
        value={currencyCode}
        onSelect={(code) => {
          setCurrencyCode(code);
          setSelectedAccountId(null);
          setCurrencyPickerOpen(false);
        }}
        onClose={() => setCurrencyPickerOpen(false)}
      />

      {/* Edit Person BottomSheet */}
      <BottomSheet
        visible={editingPerson != null}
        onClose={() => setEditingPerson(null)}
        title="Edit Person"
        subtitle="Update name or avatar color"
        maxHeightPct={0.55}
        stickyFooter
        footer={
          <Button
            title="Save Changes"
            onPress={() => void handleSaveEditPerson()}
            disabled={!editNameInput.trim()}
          />
        }
      >
        <View style={styles.sheetBody}>
          <InputField
            label="Name"
            value={editNameInput}
            onChangeText={setEditNameInput}
            placeholder="Friend's name"
          />
          <View style={styles.fieldGroup}>
            <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
              AVATAR COLOR
            </Text>
            <View style={styles.colorDotsRow}>
              {IOU_AVATAR_COLORS.map((hex) => {
                const selected = editColorInput === hex;
                return (
                  <Pressable
                    key={hex}
                    onPress={() => {
                      haptics.selection();
                      setEditColorInput(hex);
                    }}
                    style={[
                      styles.colorDot,
                      {
                        backgroundColor: hex,
                        borderWidth: selected ? 2.5 : 0,
                        borderColor: colors.textPrimary,
                        transform: [{ scale: selected ? 1.12 : 1 }],
                      },
                    ]}
                  />
                );
              })}
            </View>
          </View>
        </View>
      </BottomSheet>

      <ConfirmDialog
        visible={deleteTarget != null}
        title={deleteTarget ? `Delete ${deleteTarget.person.name}?` : 'Delete person?'}
        message={
          deleteTarget && deleteTarget.openCount > 0
            ? `${deleteTarget.person.name} still has ${deleteTarget.openCount} open ${
                deleteTarget.openCount === 1 ? 'balance' : 'balances'
              }. Deleting removes those open balances while keeping your wallet balances intact.`
            : 'Remove this person from your Shared & Splits list?'
        }
        confirmLabel="Delete"
        destructive
        loading={deletingPerson}
        preview={
          deleteTarget
            ? {
                label: deleteTarget.person.name,
                value:
                  deleteTarget.openCount > 0
                    ? `${deleteTarget.openCount} open`
                    : 'Settled',
                sublabel:
                  deleteTarget.openCount > 0
                    ? 'Open balances will also be removed'
                    : 'No open balances',
              }
            : null
        }
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDeletePerson()}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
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
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  barTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  barFill: {
    height: '100%',
  },
  metricTiles: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  metricTile: {
    flex: 1,
    padding: SPACING.sm + 2,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  metricTileHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  multiCurrencyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    paddingTop: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  currencyPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  controlsBlock: {
    gap: SPACING.sm,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    height: 42,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  list: {
    gap: SPACING.sm,
  },
  personCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  avatarXs: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarXsText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
  },
  personCopy: {
    flex: 1,
    gap: 3,
  },
  personNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  personRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  sheetBody: {
    gap: SPACING.md,
    paddingBottom: SPACING.md,
  },
  sheetFooter: {
    gap: SPACING.xs,
  },
  directionRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  directionCard: {
    flex: 1,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    gap: 4,
  },
  amountStage: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    alignItems: 'center',
    gap: SPACING.xs,
  },
  currencyTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  amountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    width: '100%',
  },
  heroAmountInput: {
    fontSize: 34,
    fontWeight: '800',
    textAlign: 'center',
    minWidth: 110,
    paddingVertical: 2,
  },
  fieldGroup: {
    gap: SPACING.xs,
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
  inlineInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    height: 44,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 4,
  },
  addPersonCard: {
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  addPersonInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  addPersonBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    height: 44,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  createPersonBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: RADII.md,
  },
  colorDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 2,
  },
  colorDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  personManageActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconActionBtn: {
    width: 32,
    height: 32,
    borderRadius: RADII.sm,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
