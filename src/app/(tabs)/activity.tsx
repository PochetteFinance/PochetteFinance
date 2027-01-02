import { openScreen } from '@/utils/openScreen';
import { openTransactionEditor } from '@/utils/openTransactionEditor';
import { SelectionLabel } from '@/components/ui/SelectionLabel';
import { NativeTabSwipeWrapper } from '@/components/ui/NativeTabSwipeWrapper';
import { dockClearance } from '@/components/ui/dockGeometry';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  View,
  type SectionListRenderItemInfo,
} from 'react-native';
import { Text, TextInput } from '@/components/Typography';
import { useVisibleCategories } from '@/components/CategoryPicker';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Coins,
  Hash,
  Search,
  SlidersHorizontal,
  Tag,
  Trash2,
  Wallet,
  X,
} from 'lucide-react-native';
import type { Account, Category, Transaction, TransactionType } from '@/types/domain';
import { useTheme, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { AnimatedPageTitle } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import { formatMoney, parseAmountToMinor } from '@/utils/money';
import { getTransactionBaseAmountMinor } from '@/services/analytics/engine';
import { formatRelativeDayHeader, toDateKey } from '@/utils/date';
import { haptics } from '@/utils/haptics';
import { AppIcon } from '@/utils/icons';
import {
  BottomSheet,
  Button,
  CloudPullToRefresh,
  ConfirmDialog,
  Divider,
  EmptyState,
  ScreenContainer,
  SegmentedControl,
  TransactionRow,
} from '@/components/ui';

type SortOrder = 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc';

interface TransactionSection {
  title: string;
  dateKey: string;
  incomeMinor: number;
  expenseMinor: number;
  data: Transaction[];
}

const TX_TYPE_FILTERS: readonly { value: TransactionType; label: string }[] = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'adjustment', label: 'Adjustment' },
];

const SORT_OPTIONS: readonly { value: SortOrder; label: string }[] = [
  { value: 'date_desc', label: 'Newest' },
  { value: 'date_asc', label: 'Oldest' },
  { value: 'amount_desc', label: 'Highest' },
  { value: 'amount_asc', label: 'Lowest' },
];

export default function ActivityScreen() {
  const bottomInset = useSafeAreaInsets().bottom;
  const { isDesktop } = useResponsive();
  const searchInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const { focusSearch } = useLocalSearchParams<{ focusSearch?: string }>();
  useFocusEffect(useCallback(() => {
    if (!focusSearch) return;
    const timer = setTimeout(() => {
      searchInputRef.current?.focus();
      router.setParams({ focusSearch: undefined });
    }, 160);
    return () => clearTimeout(timer);
  }, [focusSearch]));
  const { colors, isDark } = useTheme();
  const transactions = useFinanceStore((s) => s.transactions);
  const accounts = useFinanceStore((s) => s.accounts);
  const categories = useFinanceStore((s) => s.categories);
  const settings = useFinanceStore((s) => s.settings);
  const deleteTransaction = useFinanceStore((s) => s.deleteTransaction);
  const deleteTransactionsBulk = useFinanceStore((s) => s.deleteTransactionsBulk);

  const [search, setSearch] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [expandedFilterSection, setExpandedFilterSection] = useState<
    'categories' | 'accounts' | 'currencies' | 'tags' | null
  >(null);

  // Filter states
  const [selectedTypes, setSelectedTypes] = useState<TransactionType[]>([]);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [selectedCurrencies, setSelectedCurrencies] = useState<string[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [minAmountInput, setMinAmountInput] = useState('');
  const [maxAmountInput, setMaxAmountInput] = useState('');
  const [sortBy, setSortBy] = useState<SortOrder>('date_desc');

  // Bulk selection state
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const baseCurrency = settings.baseCurrency;
  const masked = settings.hideBalances;

  const accountMap = useMemo(() => {
    const map = new Map<string, Account>();
    for (const a of accounts) map.set(a.id, a);
    return map;
  }, [accounts]);

  const categoryMap = useMemo(() => {
    const map = new Map<string, Category>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);
  const visibleFilterCategories = useVisibleCategories('all');

  const availableCurrencies = useMemo(() => {
    const set = new Set<string>([baseCurrency]);
    for (const tx of transactions) {
      if (!tx.deletedAt) set.add(tx.currencyCode.toUpperCase());
    }
    return Array.from(set);
  }, [transactions, baseCurrency]);

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    for (const tx of transactions) {
      if (tx.deletedAt) continue;
      for (const tag of tx.tags) {
        if (tag.trim()) set.add(tag.trim());
      }
    }
    return Array.from(set).sort();
  }, [transactions]);

  const activeFilterCount =
    selectedTypes.length +
    selectedCategoryIds.length +
    selectedAccountIds.length +
    selectedCurrencies.length +
    selectedTags.length +
    (minAmountInput.trim() ? 1 : 0) +
    (maxAmountInput.trim() ? 1 : 0) +
    (sortBy !== 'date_desc' ? 1 : 0);

  const clearAllFilters = useCallback(() => {
    haptics.selection();
    setSelectedTypes([]);
    setSelectedCategoryIds([]);
    setSelectedAccountIds([]);
    setSelectedCurrencies([]);
    setSelectedTags([]);
    setMinAmountInput('');
    setMaxAmountInput('');
    setSortBy('date_desc');
  }, []);

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minMinor = minAmountInput.trim()
      ? parseAmountToMinor(minAmountInput, baseCurrency)
      : null;
    const maxMinor = maxAmountInput.trim()
      ? parseAmountToMinor(maxAmountInput, baseCurrency)
      : null;

    const typeSet = selectedTypes.length > 0 ? new Set(selectedTypes) : null;
    const categorySet = selectedCategoryIds.length > 0 ? new Set(selectedCategoryIds) : null;
    const accountSet = selectedAccountIds.length > 0 ? new Set(selectedAccountIds) : null;
    const currencySet = selectedCurrencies.length > 0 ? new Set(selectedCurrencies) : null;

    const list: Transaction[] = [];
    for (const tx of transactions) {
      if (tx.deletedAt != null) continue;
      if (typeSet && !typeSet.has(tx.type)) continue;
      if (
        categorySet &&
        (!tx.categoryId || !categorySet.has(tx.categoryId)) &&
        (!tx.subcategoryId || !categorySet.has(tx.subcategoryId))
      ) {
        continue;
      }
      if (
        accountSet &&
        !accountSet.has(tx.accountId) &&
        (!tx.toAccountId || !accountSet.has(tx.toAccountId))
      ) {
        continue;
      }
      if (currencySet && !currencySet.has(tx.currencyCode.toUpperCase())) {
        continue;
      }
      if (
        selectedTags.length > 0 &&
        !selectedTags.some((tag) => tx.tags.includes(tag))
      ) {
        continue;
      }

      const comparableAmount = getTransactionBaseAmountMinor(tx, baseCurrency);

      if (minMinor !== null && (comparableAmount === null || comparableAmount < minMinor)) continue;
      if (maxMinor !== null && (comparableAmount === null || comparableAmount > maxMinor)) continue;

      if (q) {
        const catName = tx.categoryId ? categoryMap.get(tx.categoryId)?.name ?? '' : '';
        const accName = accountMap.get(tx.accountId)?.name ?? '';
        const haystack = `${tx.merchant} ${tx.notes ?? ''} ${catName} ${accName} ${tx.tags.join(' ')}`.toLowerCase();
        if (!haystack.includes(q)) continue;
      }

      list.push(tx);
    }

    list.sort((a, b) => {
      if (sortBy === 'date_asc') {
        return a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : 0;
      }
      if (sortBy === 'amount_desc') {
        const va = getTransactionBaseAmountMinor(a, baseCurrency) ?? -1;
        const vb = getTransactionBaseAmountMinor(b, baseCurrency) ?? -1;
        return vb - va;
      }
      if (sortBy === 'amount_asc') {
        const va = getTransactionBaseAmountMinor(a, baseCurrency) ?? Number.MAX_SAFE_INTEGER;
        const vb = getTransactionBaseAmountMinor(b, baseCurrency) ?? Number.MAX_SAFE_INTEGER;
        return va - vb;
      }
      return b.occurredAt < a.occurredAt ? -1 : b.occurredAt > a.occurredAt ? 1 : 0;
    });

    return list;
  }, [
    transactions,
    search,
    selectedTypes,
    selectedCategoryIds,
    selectedAccountIds,
    selectedCurrencies,
    selectedTags,
    minAmountInput,
    maxAmountInput,
    sortBy,
    baseCurrency,
    categoryMap,
    accountMap,
  ]);

  const sections = useMemo<TransactionSection[]>(() => {
    const grouped = new Map<string, TransactionSection>();
    const orderedKeys: string[] = [];
    const now = new Date();

    for (const tx of filteredTransactions) {
      const dateKey = toDateKey(tx.occurredAt);
      let sec = grouped.get(dateKey);
      if (!sec) {
        sec = {
          dateKey,
          title: formatRelativeDayHeader(dateKey, now),
          incomeMinor: 0,
          expenseMinor: 0,
          data: [],
        };
        grouped.set(dateKey, sec);
        orderedKeys.push(dateKey);
      }
      sec.data.push(tx);

      const baseAmt =
        tx.currencyCode.toUpperCase() === baseCurrency.toUpperCase()
          ? tx.amountMinor
          : tx.baseCurrencyCode.toUpperCase() === baseCurrency.toUpperCase()
            ? tx.convertedBaseAmountMinor
            : null;

      if (baseAmt !== null) {
        if (tx.type === 'income') sec.incomeMinor += baseAmt;
        else if (tx.type === 'expense') sec.expenseMinor += baseAmt;
      }
    }

    return orderedKeys.map((k) => grouped.get(k)!);
  }, [filteredTransactions, baseCurrency]);

  const toggleSelectId = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android' || !selectionMode) return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        haptics.selection();
        exitSelectionMode();
        return true;
      });
      return () => sub.remove();
    }, [exitSelectionMode, selectionMode]),
  );

  const handleBulkDelete = useCallback(() => {
    if (selectedIds.size === 0) return;
    haptics.selection();
    setBulkDeleteOpen(true);
  }, [selectedIds]);

  const confirmBulkDelete = useCallback(async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) {
      setBulkDeleteOpen(false);
      return;
    }
    setBulkDeleting(true);
    try {
      haptics.warning();
      await deleteTransactionsBulk(ids);
      setBulkDeleteOpen(false);
      exitSelectionMode();
    } catch {
      haptics.error();
    } finally {
      setBulkDeleting(false);
    }
  }, [selectedIds, deleteTransactionsBulk, exitSelectionMode]);

  useEffect(() => {
    if (!isDesktop || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as { tagName?: string; isContentEditable?: boolean } | null;
      const tag = (target?.tagName ?? '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (event.key === '/') {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDesktop]);

  const handleDeleteOne = useCallback(
    (id: string) => {
      deleteTransaction(id).catch(() => {});
    },
    [deleteTransaction],
  );

  const toggleItem = <T,>(list: T[], item: T, setter: (next: T[]) => void) => {
    haptics.selection();
    if (list.includes(item)) setter(list.filter((x) => x !== item));
    else setter([...list, item]);
  };

  const renderItem = useCallback(
    ({ item, index, section }: SectionListRenderItemInfo<Transaction, TransactionSection>) => {
      const isSelected = selectedIds.has(item.id);
      const isFirst = index === 0;
      const isLast = index === section.data.length - 1;
      const cardBorderWidth = isDark ? 1 : StyleSheet.hairlineWidth;

      return (
        <View
          style={[
            styles.rowFrame,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderLeftWidth: cardBorderWidth,
              borderRightWidth: cardBorderWidth,
            },
            isFirst && {
              borderTopLeftRadius: RADII.lg,
              borderTopRightRadius: RADII.lg,
              borderTopWidth: cardBorderWidth,
            },
            isLast && {
              borderBottomLeftRadius: RADII.lg,
              borderBottomRightRadius: RADII.lg,
              borderBottomWidth: cardBorderWidth,
            },
          ]}
        >
          <TransactionRow
            transaction={item}
            category={item.categoryId ? categoryMap.get(item.categoryId) : null}
            account={accountMap.get(item.accountId)}
            toAccount={item.toAccountId ? accountMap.get(item.toAccountId) : null}
            baseCurrency={baseCurrency}
            masked={masked}
            selectable={selectionMode}
            selected={isSelected}
            showDivider={!isLast}
            onPress={() => {
              if (selectionMode) {
                toggleSelectId(item.id);
              } else {
                openScreen({ pathname: '/transaction/[id]', params: { id: item.id } });
              }
            }}
            onLongPress={() => {
              if (!selectionMode) {
                setSelectionMode(true);
                setSelectedIds(new Set([item.id]));
              } else {
                toggleSelectId(item.id);
              }
            }}
            onEdit={() =>
              openScreen({
                pathname: '/transaction/[id]',
                params: { id: item.id, edit: '1' },
              })
            }
            onDelete={() => handleDeleteOne(item.id)}
          />
        </View>
      );
    },
    [
      colors.surface,
      colors.border,
      isDark,
      selectedIds,
      categoryMap,
      accountMap,
      baseCurrency,
      masked,
      selectionMode,
      toggleSelectId,
      handleDeleteOne,
    ],
  );

  const renderSectionHeader = useCallback(
    ({ section }: { section: TransactionSection }) => {
      const hasCashflow = section.incomeMinor > 0 || section.expenseMinor > 0;
      const dayNetMinor = section.incomeMinor - section.expenseMinor;
      const netColor =
        dayNetMinor > 0
          ? colors.income
          : dayNetMinor < 0
            ? colors.expense
            : colors.textTertiary;

      return (
        <View style={styles.sectionHeaderWrap}>
          <View style={styles.sectionHeaderRow}>
            <Text
              style={[styles.sectionTitle, { color: colors.textPrimary }]}
              numberOfLines={1}
            >
              {section.title}
            </Text>
            {hasCashflow ? (
              <Text
                style={[styles.sectionSubtotal, { color: netColor }]}
                numberOfLines={1}
              >
                {formatMoney(dayNetMinor, baseCurrency, { showSign: true, masked })}
              </Text>
            ) : null}
            <View style={[styles.sectionRule, { backgroundColor: colors.border }]} />
          </View>
        </View>
      );
    },
    [
      colors.border,
      colors.textPrimary,
      colors.textTertiary,
      colors.income,
      colors.expense,
      baseCurrency,
      masked,
    ],
  );

  return (
    <NativeTabSwipeWrapper currentTab="activity">
    <ScreenContainer padded={false}>
      <View
        style={[
          styles.listTitleRow,
          isDesktop && { paddingTop: SPACING.lg, paddingHorizontal: SPACING.xl },
        ]}
      >
        <View style={styles.listTitleCopy}>
          {isDesktop ? (
            <AnimatedPageTitle>Activity</AnimatedPageTitle>
          ) : (
            <Text
              accessibilityRole="header"
              style={[TYPOGRAPHY.pageTitle, { color: colors.textPrimary }]}
              numberOfLines={1}
            >
              Activity
            </Text>
          )}
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]} numberOfLines={1}>
            {selectionMode
              ? selectedIds.size > 0
                ? `${selectedIds.size} selected`
                : 'Select entries'
              : `${filteredTransactions.length} ${filteredTransactions.length === 1 ? 'entry' : 'entries'}`}
          </Text>
        </View>

        {selectionMode ? (
          <View style={styles.headerActions}>
            <Button
              title={`Delete (${selectedIds.size})`}
              variant="danger"
              size="sm"
              disabled={selectedIds.size === 0}
              onPress={handleBulkDelete}
              leftElement={<Trash2 size={14} color={colors.expense} strokeWidth={2} />}
            />
            <Button title="Done" variant="secondary" size="sm" onPress={exitSelectionMode} />
          </View>
        ) : null}
      </View>

      {/* Search + Filter bar */}
      <View style={[styles.searchRow, isDesktop && { paddingHorizontal: SPACING.xl }]}>
        <View
          style={[
            styles.searchBox,
            {
              backgroundColor: isDark ? colors.surface : 'rgba(9, 9, 11, 0.038)',
              borderColor: colors.border,
            },
          ]}
        >
          <Search size={16} color={colors.textTertiary} strokeWidth={2} />
          <TextInput
            ref={searchInputRef}
            value={search}
            onChangeText={setSearch}
            placeholder={isDesktop ? 'Search transactions (/)' : 'Search'}
            placeholderTextColor={colors.textTertiary}
            selectionColor={colors.accent}
            style={[styles.searchInput, TYPOGRAPHY.callout, { color: colors.textPrimary }]}
            returnKeyType="search"
          />
          {search.length > 0 ? (
            <Pressable
              onPress={() => setSearch('')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <X size={15} color={colors.textTertiary} />
            </Pressable>
          ) : null}
        </View>

        <Pressable
          onPress={() => {
            haptics.selection();
            setExpandedFilterSection(null);
            setFilterOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="Open filters"
          style={({ pressed }) => [
            styles.filterBtn,
            {
              backgroundColor: activeFilterCount > 0
                ? colors.accentSoft
                : isDark
                  ? colors.surface
                  : 'rgba(9, 9, 11, 0.038)',
              borderColor: activeFilterCount > 0 ? colors.accent : colors.border,
              opacity: pressed ? 0.72 : 1,
            },
          ]}
        >
          <SlidersHorizontal
            size={17}
            color={activeFilterCount > 0 ? colors.accent : colors.textPrimary}
            strokeWidth={2}
          />
          {activeFilterCount > 0 ? (
            <View style={[styles.filterCountBadge, { backgroundColor: colors.accent }]}>
              <Text style={[styles.filterCountText, { color: colors.onAccent }]}>
                {activeFilterCount}
              </Text>
            </View>
          ) : null}
        </Pressable>
        {!selectionMode ? (
          <Pressable
            onPress={() => {
              haptics.selection();
              setSelectionMode(true);
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Select transactions"
            style={({ pressed }) => [
              styles.iconAction,
              {
                backgroundColor: isDark ? colors.surface : 'rgba(9, 9, 11, 0.038)',
                borderColor: colors.border,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <CheckSquare size={17} color={colors.textSecondary} strokeWidth={1.9} />
          </Pressable>
        ) : null}
      </View>

      {/* Main Date-Grouped Ledger */}
      <CloudPullToRefresh>
        {({ scrollProps }) => (
          <SectionList
            sections={sections}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            renderSectionHeader={renderSectionHeader}
            stickySectionHeadersEnabled={false}
            contentContainerStyle={[
              styles.listContent,
              isDesktop && { paddingHorizontal: SPACING.xl },
              { paddingBottom: isDesktop ? 56 : dockClearance(bottomInset) },
            ]}
            showsVerticalScrollIndicator={false}
            initialNumToRender={20}
            maxToRenderPerBatch={20}
            windowSize={9}
            removeClippedSubviews={Platform.OS !== 'web'}
            {...scrollProps}
        ListHeaderComponent={
          <View style={[styles.listFilters, isDesktop && { marginHorizontal: -SPACING.xl }]}>
              {/* Modern Minimal Type Filter Scroll Bar */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={[
                  styles.quickFilterRow,
                  isDesktop && { paddingHorizontal: SPACING.xl },
                ]}
                style={[styles.quickFilterScroll, { borderBottomColor: colors.hairline }]}
              >
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    setSelectedTypes([]);
                  }}
                  style={({ pressed }) => [
                    styles.quickPill,
                    {
                      backgroundColor:
                        selectedTypes.length === 0 ? colors.textPrimary : 'transparent',
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      TYPOGRAPHY.caption,
                      {
                        color:
                          selectedTypes.length === 0 ? colors.textInverse : colors.textSecondary,
                        fontWeight: selectedTypes.length === 0 ? '600' : '500',
                      },
                    ]}
                  >
                    All
                  </Text>
                </Pressable>

                {TX_TYPE_FILTERS.map((opt) => {
                  const active = selectedTypes.includes(opt.value);
                  const activeColor =
                    opt.value === 'income'
                      ? colors.income
                      : opt.value === 'expense'
                        ? colors.expense
                        : opt.value === 'transfer'
                          ? colors.transfer
                          : colors.accent;
                  const activeBg =
                    opt.value === 'income'
                      ? colors.incomeSoft
                      : opt.value === 'expense'
                        ? colors.expenseSoft
                        : opt.value === 'transfer'
                          ? colors.transferSoft
                          : colors.accentSoft;

                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => toggleItem(selectedTypes, opt.value, setSelectedTypes)}
                      style={({ pressed }) => [
                        styles.quickPill,
                        {
                          backgroundColor: active ? activeBg : 'transparent',
                          opacity: pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          {
                            color: active ? activeColor : colors.textSecondary,
                            fontWeight: active ? '600' : '500',
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {/* Active secondary filter chips (horizontal, single tidy row) */}
              {activeFilterCount > selectedTypes.length ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={[
                    styles.activeChipsRow,
                    isDesktop && { paddingHorizontal: SPACING.xl },
                  ]}
                  style={styles.activeChipsScroll}
                >
                  {sortBy !== 'date_desc' ? (
                    <Pressable
                      onPress={() => {
                        haptics.selection();
                        setSortBy('date_desc');
                      }}
                      style={[styles.activeChip, { backgroundColor: colors.accentSoft, borderColor: colors.accent }]}
                    >
                      <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
                        Sort: {SORT_OPTIONS.find((s) => s.value === sortBy)?.label}
                      </Text>
                      <X size={12} color={colors.accent} strokeWidth={2.4} />
                    </Pressable>
                  ) : null}
                  {selectedAccountIds.map((id) => (
                    <Pressable
                      key={`acc-${id}`}
                      onPress={() => toggleItem(selectedAccountIds, id, setSelectedAccountIds)}
                      style={[styles.activeChip, { backgroundColor: colors.surfaceSubtle, borderColor: colors.borderStrong }]}
                    >
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary }]}>
                        {accountMap.get(id)?.name ?? 'Account'}
                      </Text>
                      <X size={12} color={colors.textTertiary} strokeWidth={2.2} />
                    </Pressable>
                  ))}
                  {selectedCategoryIds.map((id) => (
                    <Pressable
                      key={`cat-${id}`}
                      onPress={() => toggleItem(selectedCategoryIds, id, setSelectedCategoryIds)}
                      style={[styles.activeChip, { backgroundColor: colors.surfaceSubtle, borderColor: colors.borderStrong }]}
                    >
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary }]}>
                        {categoryMap.get(id)?.name ?? 'Category'}
                      </Text>
                      <X size={12} color={colors.textTertiary} strokeWidth={2.2} />
                    </Pressable>
                  ))}
                  {selectedCurrencies.map((c) => (
                    <Pressable
                      key={`cur-${c}`}
                      onPress={() => toggleItem(selectedCurrencies, c, setSelectedCurrencies)}
                      style={[styles.activeChip, { backgroundColor: colors.surfaceSubtle, borderColor: colors.borderStrong }]}
                    >
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary }]}>{c}</Text>
                      <X size={12} color={colors.textTertiary} strokeWidth={2.2} />
                    </Pressable>
                  ))}
                  {selectedTags.map((tag) => (
                    <Pressable
                      key={`tag-${tag}`}
                      onPress={() => toggleItem(selectedTags, tag, setSelectedTags)}
                      style={[styles.activeChip, { backgroundColor: colors.surfaceSubtle, borderColor: colors.borderStrong }]}
                    >
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary }]}>#{tag}</Text>
                      <X size={12} color={colors.textTertiary} strokeWidth={2.2} />
                    </Pressable>
                  ))}
                  {minAmountInput.trim() || maxAmountInput.trim() ? (
                    <Pressable
                      onPress={() => {
                        haptics.selection();
                        setMinAmountInput('');
                        setMaxAmountInput('');
                      }}
                      style={[styles.activeChip, { backgroundColor: colors.surfaceSubtle, borderColor: colors.borderStrong }]}
                    >
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary }]}>
                        {minAmountInput.trim() || '0'}–{maxAmountInput.trim() || '∞'} {baseCurrency}
                      </Text>
                      <X size={12} color={colors.textTertiary} strokeWidth={2.2} />
                    </Pressable>
                  ) : null}
                  <Pressable onPress={clearAllFilters} style={styles.clearChip}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.expense, fontWeight: '600' }]}>
                      Reset all
                    </Text>
                  </Pressable>
                </ScrollView>
              ) : null}
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            icon="layers"
            title={search || activeFilterCount > 0 ? 'No matching transactions' : 'No activity yet'}
            description={
              search || activeFilterCount > 0
                ? 'Try adjusting your search query or clearing active filters.'
                : 'Tap + below to record your first expense, income, or transfer.'
            }
            actionLabel={search || activeFilterCount > 0 ? 'Clear Filters' : 'Add Transaction'}
            onAction={() => {
              if (search || activeFilterCount > 0) {
                setSearch('');
                clearAllFilters();
              } else {
                openTransactionEditor('/transaction/new');
              }
            }}
          />
        }
      />
        )}
      </CloudPullToRefresh>

      {/* Filter Bottom Sheet */}
      <BottomSheet
        visible={filterOpen}
        onClose={() => setFilterOpen(false)}
        title="Filter & Sort"
        maxHeightPct={0.94}
        contentStyle={styles.filterSheetContent}
        footer={
          <View style={styles.sheetFooter}>
            <Button
              title="Clear All"
              variant="secondary"
              size="sm"
              onPress={clearAllFilters}
              style={{ flex: 1 }}
            />
            <Button
              title={`Show ${filteredTransactions.length}`}
              size="sm"
              onPress={() => setFilterOpen(false)}
              style={{ flex: 1.4 }}
            />
          </View>
        }
      >
        <View style={styles.filterSheetBody}>
          {/* 1. Sort Order */}
          <View style={styles.filterBlock}>
            <View style={styles.filterSectionHeader}>
              <Text style={[TYPOGRAPHY.eyebrow, styles.filterEyebrow, { color: colors.textTertiary }]}>
                SORT BY
              </Text>
              {sortBy !== 'date_desc' ? (
                <Pressable onPress={() => setSortBy('date_desc')} hitSlop={8}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>Reset</Text>
                </Pressable>
              ) : null}
            </View>
            <SegmentedControl
              options={SORT_OPTIONS}
              value={sortBy}
              onChange={setSortBy}
              size="sm"
            />
          </View>

          {/* 2. Transaction Type (Single-row 4-column strip) */}
          <View style={styles.filterBlock}>
            <View style={styles.filterSectionHeader}>
              <Text style={[TYPOGRAPHY.eyebrow, styles.filterEyebrow, { color: colors.textTertiary }]}>
                TRANSACTION TYPE
              </Text>
              {selectedTypes.length > 0 ? (
                <Pressable onPress={() => setSelectedTypes([])} hitSlop={8}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>Clear</Text>
                </Pressable>
              ) : null}
            </View>
            <View style={styles.typeGrid}>
              {TX_TYPE_FILTERS.map((opt) => {
                const active = selectedTypes.includes(opt.value);
                const tint =
                  opt.value === 'income'
                    ? colors.income
                    : opt.value === 'expense'
                      ? colors.expense
                      : opt.value === 'transfer'
                        ? colors.transfer
                        : colors.accent;
                const tintBg =
                  opt.value === 'income'
                    ? colors.incomeSoft
                    : opt.value === 'expense'
                      ? colors.expenseSoft
                      : opt.value === 'transfer'
                        ? colors.transferSoft
                        : colors.accentSoft;
                const Icon =
                  opt.value === 'income'
                    ? ArrowDownLeft
                    : opt.value === 'expense'
                      ? ArrowUpRight
                      : opt.value === 'transfer'
                        ? ArrowLeftRight
                        : SlidersHorizontal;
                const shortLabel = opt.value === 'adjustment' ? 'Adjust' : opt.label;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => toggleItem(selectedTypes, opt.value, setSelectedTypes)}
                    style={[
                      styles.typeTile,
                      {
                        backgroundColor: active ? tintBg : colors.surfaceSubtle,
                        borderColor: active ? tint : colors.border,
                      },
                    ]}
                  >
                    <Icon size={15} color={active ? tint : colors.textSecondary} strokeWidth={2} />
                    <SelectionLabel
                      selected={active}
                      style={[styles.typeTileLabel, { color: colors.textPrimary, fontWeight: '500' }]}
                      selectedStyle={{ color: tint, fontWeight: '600' }}
                      numberOfLines={1}
                    >
                      {shortLabel}
                    </SelectionLabel>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* 3. Structured Accordion Filter Rows (Zero Pills) */}
          <View style={styles.filterBlock}>
            <Text style={[TYPOGRAPHY.eyebrow, styles.filterEyebrow, { color: colors.textTertiary }]}>
              FILTERS
            </Text>
            <View
              style={[
                styles.filterMenuCard,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}
            >
              {/* Categories Row */}
              <Pressable
                onPress={() => {
                  haptics.selection();
                  setExpandedFilterSection((s) => (s === 'categories' ? null : 'categories'));
                }}
                style={styles.filterMenuRow}
              >
                <View style={[styles.filterMenuIcon, { backgroundColor: colors.surface }]}>
                  <Tag size={14} color={colors.textSecondary} strokeWidth={1.9} />
                </View>
                <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, flex: 1 }]}>
                  Categories
                </Text>
                <SelectionLabel
                  selected={selectedCategoryIds.length > 0}
                  style={[TYPOGRAPHY.caption, { color: colors.textTertiary, fontWeight: '500' }]}
                  selectedStyle={{ color: colors.accent, fontWeight: '600' }}
                >
                  {selectedCategoryIds.length === 0
                    ? 'All'
                    : selectedCategoryIds.length === 1
                      ? categoryMap.get(selectedCategoryIds[0])?.name ?? '1 selected'
                      : `${selectedCategoryIds.length} selected`}
                </SelectionLabel>
                {expandedFilterSection === 'categories' ? (
                  <ChevronDown size={16} color={colors.textTertiary} />
                ) : (
                  <ChevronRight size={16} color={colors.textTertiary} />
                )}
              </Pressable>

              {expandedFilterSection === 'categories' ? (
                <ScrollView
                  style={[styles.filterChecklist, styles.filterChecklistScroll, { borderTopColor: colors.hairline }]}
                  showsVerticalScrollIndicator={false}
                  nestedScrollEnabled
                >
                  {selectedCategoryIds.length > 0 ? (
                    <Pressable
                      onPress={() => {
                        haptics.selection();
                        setSelectedCategoryIds([]);
                      }}
                      style={styles.checklistClearRow}
                    >
                      <Text style={[TYPOGRAPHY.caption, { color: colors.expense, fontWeight: '600' }]}>
                        Clear selected categories
                      </Text>
                    </Pressable>
                  ) : null}
                  {visibleFilterCategories.map((cat) => {
                    const active = selectedCategoryIds.includes(cat.id);
                    return (
                      <Pressable
                        key={cat.id}
                        onPress={() => toggleItem(selectedCategoryIds, cat.id, setSelectedCategoryIds)}
                        style={[
                          styles.checklistRow,
                          active && { backgroundColor: `${cat.color}14` },
                        ]}
                      >
                        <View style={[styles.checklistIcon, { backgroundColor: `${cat.color}1F` }]}>
                          <AppIcon name={cat.icon} size={15} color={cat.color} />
                        </View>
                        <SelectionLabel
                          selected={active}
                          style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '400' }]}
                          selectedStyle={{ fontWeight: '600' }}
                          containerStyle={{ flex: 1 }}
                          numberOfLines={1}
                        >
                          {cat.name}
                        </SelectionLabel>
                        <View
                          style={[
                            styles.checkCircle,
                            {
                              backgroundColor: active ? colors.accent : 'transparent',
                              borderColor: active ? colors.accent : colors.borderStrong,
                            },
                          ]}
                        >
                          {active ? <Check size={12} color={colors.onAccent} strokeWidth={2.8} /> : null}
                        </View>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}

              {/* Accounts Row */}
              {accounts.filter((a) => !a.deletedAt).length > 0 ? (
                <>
                  <Divider inset={52} />
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setExpandedFilterSection((s) => (s === 'accounts' ? null : 'accounts'));
                    }}
                    style={styles.filterMenuRow}
                  >
                    <View style={[styles.filterMenuIcon, { backgroundColor: colors.surface }]}>
                      <Wallet size={14} color={colors.textSecondary} strokeWidth={1.9} />
                    </View>
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, flex: 1 }]}>
                      Accounts
                    </Text>
                    <SelectionLabel
                      selected={selectedAccountIds.length > 0}
                      style={[TYPOGRAPHY.caption, { color: colors.textTertiary, fontWeight: '500' }]}
                      selectedStyle={{ color: colors.accent, fontWeight: '600' }}
                    >
                      {selectedAccountIds.length === 0
                        ? 'All'
                        : selectedAccountIds.length === 1
                          ? accountMap.get(selectedAccountIds[0])?.name ?? '1 selected'
                          : `${selectedAccountIds.length} selected`}
                    </SelectionLabel>
                    {expandedFilterSection === 'accounts' ? (
                      <ChevronDown size={16} color={colors.textTertiary} />
                    ) : (
                      <ChevronRight size={16} color={colors.textTertiary} />
                    )}
                  </Pressable>

                  {expandedFilterSection === 'accounts' ? (
                    <ScrollView
                      style={[styles.filterChecklist, styles.filterChecklistScroll, { borderTopColor: colors.hairline }]}
                      showsVerticalScrollIndicator={false}
                      nestedScrollEnabled
                    >
                      {accounts
                        .filter((a) => !a.deletedAt)
                        .map((acc) => {
                          const active = selectedAccountIds.includes(acc.id);
                          return (
                            <Pressable
                              key={acc.id}
                              onPress={() =>
                                toggleItem(selectedAccountIds, acc.id, setSelectedAccountIds)
                              }
                              style={[
                                styles.checklistRow,
                                active && { backgroundColor: colors.accentSoft },
                              ]}
                            >
                              <View style={[styles.checklistIcon, { backgroundColor: colors.surface }]}>
                                <AppIcon name={acc.icon} size={15} color={colors.textSecondary} />
                              </View>
                              <View style={{ flex: 1 }}>
                                <SelectionLabel
                                  selected={active}
                                  style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '400' }]}
                                  selectedStyle={{ fontWeight: '600' }}
                                  numberOfLines={1}
                                >
                                  {acc.name}
                                </SelectionLabel>
                                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                                  {acc.currencyCode}
                                </Text>
                              </View>
                              <View
                                style={[
                                  styles.checkCircle,
                                  {
                                    backgroundColor: active ? colors.accent : 'transparent',
                                    borderColor: active ? colors.accent : colors.borderStrong,
                                  },
                                ]}
                              >
                                {active ? <Check size={12} color={colors.onAccent} strokeWidth={2.8} /> : null}
                              </View>
                            </Pressable>
                          );
                        })}
                    </ScrollView>
                  ) : null}
                </>
              ) : null}

              {/* Currency Row */}
              {availableCurrencies.length > 1 ? (
                <>
                  <Divider inset={52} />
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setExpandedFilterSection((s) => (s === 'currencies' ? null : 'currencies'));
                    }}
                    style={styles.filterMenuRow}
                  >
                    <View style={[styles.filterMenuIcon, { backgroundColor: colors.surface }]}>
                      <Coins size={14} color={colors.textSecondary} strokeWidth={1.9} />
                    </View>
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, flex: 1 }]}>
                      Currency
                    </Text>
                    <SelectionLabel
                      selected={selectedCurrencies.length > 0}
                      style={[TYPOGRAPHY.caption, { color: colors.textTertiary, fontWeight: '500' }]}
                      selectedStyle={{ color: colors.accent, fontWeight: '600' }}
                    >
                      {selectedCurrencies.length === 0 ? 'All' : selectedCurrencies.join(', ')}
                    </SelectionLabel>
                    {expandedFilterSection === 'currencies' ? (
                      <ChevronDown size={16} color={colors.textTertiary} />
                    ) : (
                      <ChevronRight size={16} color={colors.textTertiary} />
                    )}
                  </Pressable>

                  {expandedFilterSection === 'currencies' ? (
                    <View style={[styles.filterChecklist, { borderTopColor: colors.hairline }]}>
                      {availableCurrencies.map((code) => {
                        const active = selectedCurrencies.includes(code);
                        return (
                          <Pressable
                            key={code}
                            onPress={() => toggleItem(selectedCurrencies, code, setSelectedCurrencies)}
                            style={[
                              styles.checklistRow,
                              active && { backgroundColor: colors.accentSoft },
                            ]}
                          >
                            <SelectionLabel
                              selected={active}
                              style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '400' }]}
                              selectedStyle={{ fontWeight: '600' }}
                              containerStyle={{ flex: 1 }}
                            >
                              {code}
                            </SelectionLabel>
                            <View
                              style={[
                                styles.checkCircle,
                                {
                                  backgroundColor: active ? colors.accent : 'transparent',
                                  borderColor: active ? colors.accent : colors.borderStrong,
                                },
                              ]}
                            >
                              {active ? <Check size={12} color={colors.onAccent} strokeWidth={2.8} /> : null}
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                </>
              ) : null}

              {/* Tags Row */}
              {availableTags.length > 0 ? (
                <>
                  <Divider inset={52} />
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setExpandedFilterSection((s) => (s === 'tags' ? null : 'tags'));
                    }}
                    style={styles.filterMenuRow}
                  >
                    <View style={[styles.filterMenuIcon, { backgroundColor: colors.surface }]}>
                      <Hash size={14} color={colors.textSecondary} strokeWidth={1.9} />
                    </View>
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, flex: 1 }]}>
                      Tags
                    </Text>
                    <SelectionLabel
                      selected={selectedTags.length > 0}
                      style={[TYPOGRAPHY.caption, { color: colors.textTertiary, fontWeight: '500' }]}
                      selectedStyle={{ color: colors.accent, fontWeight: '600' }}
                    >
                      {selectedTags.length === 0 ? 'All' : `${selectedTags.length} selected`}
                    </SelectionLabel>
                    {expandedFilterSection === 'tags' ? (
                      <ChevronDown size={16} color={colors.textTertiary} />
                    ) : (
                      <ChevronRight size={16} color={colors.textTertiary} />
                    )}
                  </Pressable>

                  {expandedFilterSection === 'tags' ? (
                    <View style={[styles.filterChecklist, { borderTopColor: colors.hairline }]}>
                      {availableTags.map((tag) => {
                        const active = selectedTags.includes(tag);
                        return (
                          <Pressable
                            key={tag}
                            onPress={() => toggleItem(selectedTags, tag, setSelectedTags)}
                            style={[
                              styles.checklistRow,
                              active && { backgroundColor: colors.accentSoft },
                            ]}
                          >
                            <SelectionLabel
                              selected={active}
                              style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '400' }]}
                              selectedStyle={{ fontWeight: '600' }}
                              containerStyle={{ flex: 1 }}
                            >
                              #{tag}
                            </SelectionLabel>
                            <View
                              style={[
                                styles.checkCircle,
                                {
                                  backgroundColor: active ? colors.accent : 'transparent',
                                  borderColor: active ? colors.accent : colors.borderStrong,
                                },
                              ]}
                            >
                              {active ? <Check size={12} color={colors.onAccent} strokeWidth={2.8} /> : null}
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                </>
              ) : null}
            </View>
          </View>

          {/* 4. Amount Range */}
          <View style={styles.filterBlock}>
            <View style={styles.filterSectionHeader}>
              <Text style={[TYPOGRAPHY.eyebrow, styles.filterEyebrow, { color: colors.textTertiary }]}>
                AMOUNT RANGE ({baseCurrency})
              </Text>
              {minAmountInput.trim() || maxAmountInput.trim() ? (
                <Pressable
                  onPress={() => {
                    setMinAmountInput('');
                    setMaxAmountInput('');
                  }}
                  hitSlop={8}
                >
                  <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>Clear</Text>
                </Pressable>
              ) : null}
            </View>
            <View style={styles.amountRangeRow}>
              <TextInput
                placeholder="Min"
                placeholderTextColor={colors.textTertiary}
                keyboardType="decimal-pad"
                value={minAmountInput}
                onChangeText={setMinAmountInput}
                style={[
                  TYPOGRAPHY.callout,
                  styles.amountInput,
                  {
                    color: colors.textPrimary,
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                  },
                ]}
              />
              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, alignSelf: 'center' }]}>—</Text>
              <TextInput
                placeholder="Max"
                placeholderTextColor={colors.textTertiary}
                keyboardType="decimal-pad"
                value={maxAmountInput}
                onChangeText={setMaxAmountInput}
                style={[
                  TYPOGRAPHY.callout,
                  styles.amountInput,
                  {
                    color: colors.textPrimary,
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                  },
                ]}
              />
            </View>
          </View>
        </View>
      </BottomSheet>

      <ConfirmDialog
        visible={bulkDeleteOpen}
        title={`Delete ${selectedIds.size} ${selectedIds.size === 1 ? 'transaction' : 'transactions'}?`}
        message="Account balances will be updated automatically."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        loading={bulkDeleting}
        onCancel={() => setBulkDeleteOpen(false)}
        onConfirm={() => {
          confirmBulkDelete().catch(() => {});
        }}
      />
    </ScreenContainer>
    </NativeTabSwipeWrapper>
  );
}

const styles = StyleSheet.create({
  listTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xs,
    gap: SPACING.sm,
  },
  listTitleCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  listFilters: { marginHorizontal: -SPACING.md },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconAction: {
    width: 42,
    height: 42,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchRow: {
    paddingTop: SPACING.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: SPACING.md,
    marginBottom: SPACING.xs,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 6,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  filterBtn: {
    width: 42,
    height: 42,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  filterCountBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  filterCountText: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  quickFilterScroll: {
    flexGrow: 0,
    flexShrink: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 4,
  },
  quickFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingTop: 4,
    paddingBottom: 10,
    gap: 6,
  },
  quickPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  quickPillDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  activeChipsScroll: {
    flexGrow: 0,
    flexShrink: 0,
    marginTop: 2,
    marginBottom: 4,
  },
  activeChipsRow: {
    flexDirection: 'row',
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
    gap: 6,
    alignItems: 'center',
  },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  clearChip: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  listContent: {
    paddingHorizontal: SPACING.md,
  },
  sectionHeaderWrap: {
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xs,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sectionTitle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    letterSpacing: -0.1,
    flexShrink: 1,
  },
  sectionSubtotal: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  sectionRule: {
    flex: 1,
    minWidth: 16,
    height: StyleSheet.hairlineWidth,
    marginLeft: 4,
  },
  rowFrame: {
    overflow: 'hidden',
  },
  sheetFooter: {
    flexDirection: 'row',
    gap: 10,
  },
  filterSheetContent: {
    paddingTop: 10,
    paddingBottom: 10,
  },
  filterSheetBody: {
    gap: 12,
  },
  filterBlock: {
    gap: 6,
  },
  filterEyebrow: {
    letterSpacing: 0.7,
    marginLeft: 2,
  },
  filterSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  filterMenuCard: {
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  filterMenuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  filterMenuIcon: {
    width: 26,
    height: 26,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChecklist: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 4,
  },
  filterChecklistScroll: {
    maxHeight: 180,
  },
  checklistClearRow: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: 'flex-end',
  },
  checklistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  checklistIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeGrid: {
    flexDirection: 'row',
    gap: 6,
  },
  typeTile: {
    flex: 1,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: RADII.sm,
    borderWidth: 1,
  },
  typeTileLabel: {
    fontSize: 11,
    lineHeight: 14,
  },
  amountRangeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  amountInput: {
    flex: 1,
    minWidth: 0,
    height: 44,
    borderRadius: RADII.sm,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontVariant: ['tabular-nums'],
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
});
