import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
  type SectionListRenderItemInfo,
} from 'react-native';
import { router } from 'expo-router';
import {
  CheckSquare,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react-native';
import type { Account, Category, Transaction, TransactionType } from '@/types/domain';
import { useTheme, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import { formatMoney, parseAmountToMinor } from '@/utils/money';
import { formatRelativeDayHeader, toDateKey } from '@/utils/date';
import { haptics } from '@/utils/haptics';
import {
  Badge,
  BottomSheet,
  Button,
  EmptyState,
  InputField,
  ScreenContainer,
  SegmentedControl,
  TransactionRow,
  UndoBanner,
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
  const { colors } = useTheme();
  const transactions = useFinanceStore((s) => s.transactions);
  const accounts = useFinanceStore((s) => s.accounts);
  const categories = useFinanceStore((s) => s.categories);
  const settings = useFinanceStore((s) => s.settings);
  const deleteTransaction = useFinanceStore((s) => s.deleteTransaction);
  const deleteTransactionsBulk = useFinanceStore((s) => s.deleteTransactionsBulk);

  const [search, setSearch] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);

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

    const list: Transaction[] = [];
    for (const tx of transactions) {
      if (tx.deletedAt != null) continue;
      if (selectedTypes.length > 0 && !selectedTypes.includes(tx.type)) continue;
      if (
        selectedCategoryIds.length > 0 &&
        (!tx.categoryId || !selectedCategoryIds.includes(tx.categoryId))
      ) {
        continue;
      }
      if (
        selectedAccountIds.length > 0 &&
        !selectedAccountIds.includes(tx.accountId) &&
        (!tx.toAccountId || !selectedAccountIds.includes(tx.toAccountId))
      ) {
        continue;
      }
      if (
        selectedCurrencies.length > 0 &&
        !selectedCurrencies.includes(tx.currencyCode.toUpperCase())
      ) {
        continue;
      }
      if (
        selectedTags.length > 0 &&
        !selectedTags.some((tag) => tx.tags.includes(tag))
      ) {
        continue;
      }

      const comparableAmount =
        tx.currencyCode.toUpperCase() === baseCurrency.toUpperCase()
          ? tx.amountMinor
          : tx.convertedBaseAmountMinor ?? tx.amountMinor;

      if (minMinor !== null && comparableAmount < minMinor) continue;
      if (maxMinor !== null && comparableAmount > maxMinor) continue;

      if (q) {
        const catName = tx.categoryId ? categoryMap.get(tx.categoryId)?.name ?? '' : '';
        const accName = accountMap.get(tx.accountId)?.name ?? '';
        const haystack = `${tx.merchant} ${tx.notes ?? ''} ${catName} ${accName} ${tx.tags.join(' ')}`.toLowerCase();
        if (!haystack.includes(q)) continue;
      }

      list.push(tx);
    }

    list.sort((a, b) => {
      if (sortBy === 'date_asc') return a.occurredAt.localeCompare(b.occurredAt);
      if (sortBy === 'amount_desc') {
        const va = a.convertedBaseAmountMinor ?? a.amountMinor;
        const vb = b.convertedBaseAmountMinor ?? b.amountMinor;
        return vb - va;
      }
      if (sortBy === 'amount_asc') {
        const va = a.convertedBaseAmountMinor ?? a.amountMinor;
        const vb = b.convertedBaseAmountMinor ?? b.amountMinor;
        return va - vb;
      }
      return b.occurredAt.localeCompare(a.occurredAt);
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

  const handleBulkDelete = useCallback(() => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    const execute = async () => {
      haptics.warning();
      await deleteTransactionsBulk(ids);
      exitSelectionMode();
    };

    if (Platform.OS === 'web') {
      execute().catch(() => {});
      return;
    }

    Alert.alert(
      `Delete ${ids.length} ${ids.length === 1 ? 'transaction' : 'transactions'}?`,
      'Account balances will be updated automatically.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            execute().catch(() => {});
          },
        },
      ],
    );
  }, [selectedIds, deleteTransactionsBulk, exitSelectionMode]);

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

      return (
        <View
          style={[
            styles.rowFrame,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderTopLeftRadius: isFirst ? RADII.lg : 0,
              borderTopRightRadius: isFirst ? RADII.lg : 0,
              borderBottomLeftRadius: isLast ? RADII.lg : 0,
              borderBottomRightRadius: isLast ? RADII.lg : 0,
              borderTopWidth: isFirst ? StyleSheet.hairlineWidth : 0,
              borderBottomWidth: isLast ? StyleSheet.hairlineWidth : 0,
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
                router.push({ pathname: '/transaction/[id]', params: { id: item.id } });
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
              router.push({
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
      selectedIds,
      colors.surface,
      colors.border,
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
    ({ section }: { section: TransactionSection }) => (
      <View style={[styles.sectionHeader, { backgroundColor: colors.background }]}>
        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
          {section.title}
        </Text>
        <View style={styles.sectionTotals}>
          {section.incomeMinor > 0 ? (
            <Text style={[styles.sectionSubtotal, { color: colors.income }]}>
              +{formatMoney(section.incomeMinor, baseCurrency, { masked })}
            </Text>
          ) : null}
          {section.expenseMinor > 0 ? (
            <Text style={[styles.sectionSubtotal, { color: colors.textTertiary }]}>
              −{formatMoney(section.expenseMinor, baseCurrency, { masked })}
            </Text>
          ) : null}
        </View>
      </View>
    ),
    [colors.background, colors.textSecondary, colors.income, colors.textTertiary, baseCurrency, masked],
  );

  return (
    <ScreenContainer padded={false}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={[TYPOGRAPHY.title1, { color: colors.textPrimary }]}>Activity</Text>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginTop: 2 }]}>
            {filteredTransactions.length}{' '}
            {filteredTransactions.length === 1 ? 'entry' : 'entries'}
          </Text>
        </View>

        <View style={styles.headerActions}>
          {selectionMode ? (
            <>
              <Button
                title={`Delete (${selectedIds.size})`}
                variant="danger"
                size="sm"
                disabled={selectedIds.size === 0}
                onPress={handleBulkDelete}
                leftElement={<Trash2 size={14} color={colors.expense} strokeWidth={2} />}
              />
              <Button title="Done" variant="secondary" size="sm" onPress={exitSelectionMode} />
            </>
          ) : (
            <Pressable
              onPress={() => {
                haptics.selection();
                setSelectionMode(true);
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Select transactions"
              style={[
                styles.iconAction,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <CheckSquare size={18} color={colors.textSecondary} strokeWidth={1.9} />
            </Pressable>
          )}
        </View>
      </View>

      {/* Search + Filter bar */}
      <View style={styles.searchRow}>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Search size={17} color={colors.textTertiary} strokeWidth={2} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search merchants, notes, tags..."
            placeholderTextColor={colors.textTertiary}
            selectionColor={colors.accent}
            style={[styles.searchInput, TYPOGRAPHY.body, { color: colors.textPrimary }]}
            returnKeyType="search"
          />
          {search.length > 0 ? (
            <Pressable
              onPress={() => setSearch('')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <X size={16} color={colors.textTertiary} />
            </Pressable>
          ) : null}
        </View>

        <Pressable
          onPress={() => {
            haptics.selection();
            setFilterOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="Open filters"
          style={[
            styles.filterBtn,
            {
              backgroundColor: activeFilterCount > 0 ? colors.accentSoft : colors.surface,
              borderColor: activeFilterCount > 0 ? colors.accent : colors.border,
            },
          ]}
        >
          <SlidersHorizontal
            size={18}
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
      </View>

      {/* Active filter chips */}
      {activeFilterCount > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.activeChipsRow}
          style={styles.activeChipsScroll}
        >
          {selectedTypes.map((t) => (
            <Pressable
              key={`type-${t}`}
              onPress={() => toggleItem(selectedTypes, t, setSelectedTypes)}
            >
              <Badge label={`${t} ×`} tone="accent" size="md" />
            </Pressable>
          ))}
          {selectedCurrencies.map((c) => (
            <Pressable
              key={`cur-${c}`}
              onPress={() => toggleItem(selectedCurrencies, c, setSelectedCurrencies)}
            >
              <Badge label={`${c} ×`} tone="neutral" size="md" />
            </Pressable>
          ))}
          {selectedAccountIds.map((id) => (
            <Pressable
              key={`acc-${id}`}
              onPress={() => toggleItem(selectedAccountIds, id, setSelectedAccountIds)}
            >
              <Badge label={`${accountMap.get(id)?.name ?? 'Account'} ×`} tone="neutral" size="md" />
            </Pressable>
          ))}
          {selectedCategoryIds.map((id) => (
            <Pressable
              key={`cat-${id}`}
              onPress={() => toggleItem(selectedCategoryIds, id, setSelectedCategoryIds)}
            >
              <Badge label={`${categoryMap.get(id)?.name ?? 'Category'} ×`} tone="neutral" size="md" />
            </Pressable>
          ))}
          {selectedTags.map((tag) => (
            <Pressable
              key={`tag-${tag}`}
              onPress={() => toggleItem(selectedTags, tag, setSelectedTags)}
            >
              <Badge label={`#${tag} ×`} tone="neutral" size="md" />
            </Pressable>
          ))}
          <Pressable onPress={clearAllFilters} style={styles.clearChip}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.expense }]}>Clear all</Text>
          </Pressable>
        </ScrollView>
      ) : null}

      {/* Main Date-Grouped Ledger */}
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        renderSectionHeader={renderSectionHeader}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        initialNumToRender={20}
        maxToRenderPerBatch={20}
        windowSize={9}
        removeClippedSubviews={Platform.OS !== 'web'}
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
                router.push('/transaction/new');
              }
            }}
          />
        }
      />

      <UndoBanner aboveDock />

      {/* Filter Bottom Sheet */}
      <BottomSheet
        visible={filterOpen}
        onClose={() => setFilterOpen(false)}
        title="Filter & Sort"
        subtitle="Refine your transaction ledger"
        footer={
          <View style={styles.sheetFooter}>
            <Button
              title="Clear All"
              variant="secondary"
              onPress={clearAllFilters}
              style={{ flex: 1 }}
            />
            <Button
              title={`Show ${filteredTransactions.length}`}
              onPress={() => setFilterOpen(false)}
              style={{ flex: 1.4 }}
            />
          </View>
        }
      >
        <View style={{ gap: SPACING.lg }}>
          {/* Sort */}
          <View style={{ gap: 8 }}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Sort Order</Text>
            <SegmentedControl
              options={SORT_OPTIONS}
              value={sortBy}
              onChange={setSortBy}
              size="sm"
            />
          </View>

          {/* Transaction Type */}
          <View style={{ gap: 8 }}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Type</Text>
            <View style={styles.chipWrap}>
              {TX_TYPE_FILTERS.map((opt) => {
                const active = selectedTypes.includes(opt.value);
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => toggleItem(selectedTypes, opt.value, setSelectedTypes)}
                    style={[
                      styles.filterChip,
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
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Currencies */}
          {availableCurrencies.length > 1 ? (
            <View style={{ gap: 8 }}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Currency</Text>
              <View style={styles.chipWrap}>
                {availableCurrencies.map((code) => {
                  const active = selectedCurrencies.includes(code);
                  return (
                    <Pressable
                      key={code}
                      onPress={() => toggleItem(selectedCurrencies, code, setSelectedCurrencies)}
                      style={[
                        styles.filterChip,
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
          ) : null}

          {/* Accounts */}
          {accounts.length > 0 ? (
            <View style={{ gap: 8 }}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Accounts</Text>
              <View style={styles.chipWrap}>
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
                          styles.filterChip,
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
                          {acc.name}
                        </Text>
                      </Pressable>
                    );
                  })}
              </View>
            </View>
          ) : null}

          {/* Categories */}
          <View style={{ gap: 8 }}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Categories</Text>
            <View style={styles.chipWrap}>
              {categories
                .filter((c) => !c.deletedAt && !c.parentId)
                .map((cat) => {
                  const active = selectedCategoryIds.includes(cat.id);
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() =>
                        toggleItem(selectedCategoryIds, cat.id, setSelectedCategoryIds)
                      }
                      style={[
                        styles.filterChip,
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
                        {cat.name}
                      </Text>
                    </Pressable>
                  );
                })}
            </View>
          </View>

          {/* Tags */}
          {availableTags.length > 0 ? (
            <View style={{ gap: 8 }}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Tags</Text>
              <View style={styles.chipWrap}>
                {availableTags.map((tag) => {
                  const active = selectedTags.includes(tag);
                  return (
                    <Pressable
                      key={tag}
                      onPress={() => toggleItem(selectedTags, tag, setSelectedTags)}
                      style={[
                        styles.filterChip,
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
                        #{tag}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          {/* Amount Range */}
          <View style={{ gap: 8 }}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
              Amount Range ({baseCurrency})
            </Text>
            <View style={styles.amountRangeRow}>
              <InputField
                placeholder="Min"
                keyboardType="decimal-pad"
                value={minAmountInput}
                onChangeText={setMinAmountInput}
                containerStyle={{ flex: 1 }}
              />
              <InputField
                placeholder="Max"
                keyboardType="decimal-pad"
                value={maxAmountInput}
                onChangeText={setMaxAmountInput}
                containerStyle={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </BottomSheet>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.sm,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconAction: {
    width: 40,
    height: 40,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: SPACING.md,
    marginBottom: SPACING.sm,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.sm,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 8,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  filterBtn: {
    width: 46,
    height: 46,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  filterCountBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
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
  activeChipsScroll: {
    flexGrow: 0,
    marginBottom: SPACING.xs,
  },
  activeChipsRow: {
    paddingHorizontal: SPACING.md,
    gap: 8,
    alignItems: 'center',
  },
  clearChip: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  listContent: {
    paddingHorizontal: SPACING.md,
    paddingBottom: 124,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xs,
    paddingHorizontal: 4,
  },
  sectionTotals: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sectionSubtotal: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  rowFrame: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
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
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  amountRangeRow: {
    flexDirection: 'row',
    gap: 10,
  },
});
