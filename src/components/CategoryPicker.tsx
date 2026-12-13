import React, { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ArrowLeft, Check, ChevronRight, Layers, Search, SlidersHorizontal } from 'lucide-react-native';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { Text, TextInput } from '@/components/Typography';
import { IconBadge } from '@/components/ui';
import { useFinanceStore } from '@/store/useFinanceStore';
import { RADII, TYPOGRAPHY, useTheme } from '@/theme';
import type { Category, CategoryKind } from '@/types/domain';
import { haptics } from '@/utils/haptics';

/**
 * Single source of truth for active top-level categories across the app,
 * ordered by recent usage then sortOrder.
 */
export function useVisibleCategories(kind: CategoryKind | 'all' = 'all'): Category[] {
  const categories = useFinanceStore((s) => s.categories);
  const recentCategoryIds = useFinanceStore((s) => s.settings.recentCategoryIds);

  return useMemo(() => {
    const recentOrder = new Map<string, number>();
    recentCategoryIds.forEach((id, idx) => recentOrder.set(id, idx));

    return categories
      .filter(
        (c) =>
          !c.deletedAt &&
          !c.isArchived &&
          !c.parentId &&
          (kind === 'all' || c.kind === kind),
      )
      .sort((a, b) => {
        const ra = recentOrder.get(a.id);
        const rb = recentOrder.get(b.id);
        if (ra !== undefined && rb !== undefined) return ra - rb;
        if (ra !== undefined) return -1;
        if (rb !== undefined) return 1;
        return a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
      });
  }, [categories, kind, recentCategoryIds]);
}

export interface CategoryPickerProps {
  visible: boolean;
  /** Optional explicit list; when omitted, pulls directly from useVisibleCategories(kind). */
  categories?: readonly Category[];
  kind?: CategoryKind | 'all';
  selectedId: string | null;
  excludeId?: string | null;
  onSelect: (id: string) => void;
  onSelectNone?: () => void;
  allowNone?: boolean;
  noneLabel?: string;
  onClose: () => void;
}

export function CategoryPicker({
  visible,
  categories: providedCategories,
  kind = 'all',
  selectedId,
  excludeId = null,
  onSelect,
  onSelectNone,
  allowNone = false,
  noneLabel = 'Overall',
  onClose,
}: CategoryPickerProps) {
  const { colors, reducedMotion } = useTheme();
  const transactions = useFinanceStore((state) => state.transactions);
  const storeCategories = useVisibleCategories(kind);
  const categories = useMemo(() => {
    const base = providedCategories ?? storeCategories;
    return excludeId ? base.filter((c) => c.id !== excludeId) : base;
  }, [excludeId, providedCategories, storeCategories]);
  const [query, setQuery] = useState('');

  const frequent = useMemo(() => {
    if (!visible) return [];
    const counts = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.deletedAt || !tx.categoryId) continue;
      counts.set(tx.categoryId, (counts.get(tx.categoryId) ?? 0) + 1);
    }
    return categories
      .filter((category) => counts.has(category.id))
      .sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0))
      .slice(0, 5);
  }, [visible, categories, transactions]);

  const search = query.trim().toLocaleLowerCase();
  const all = [...categories]
    .filter((item) => item.name.toLocaleLowerCase().includes(search))
    .sort((a, b) => a.name.localeCompare(b.name));

  function close() {
    setQuery('');
    onClose();
  }

  function rows(items: readonly Category[]) {
    return items.map((category) => {
      const selected = selectedId === category.id;
      return (
        <Pressable
          key={category.id}
          accessibilityRole="button"
          accessibilityState={{ selected }}
          onPress={() => {
            haptics.selection();
            setQuery('');
            onSelect(category.id);
          }}
          style={({ pressed }) => [
            styles.row,
            selected && { backgroundColor: colors.accentSoft },
            pressed && { backgroundColor: colors.surfacePressed },
          ]}
        >
          <IconBadge
            name={category.icon}
            size={36}
            iconSize={17}
            color={category.color}
            backgroundColor={`${category.color}1A`}
          />
          <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, flex: 1 }]}>
            {category.name}
          </Text>
          {selected && <Check size={19} color={colors.accent} strokeWidth={2.2} />}
        </Pressable>
      );
    });
  }

  return (
    <Modal visible={visible} animationType={reducedMotion ? 'none' : 'slide'} onRequestClose={close}>
      <SafeAreaView style={[styles.page, { backgroundColor: colors.background }]}>
        <View style={styles.header}>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
            <ArrowLeft size={22} color={colors.textPrimary} />
          </Pressable>
          <Text style={[TYPOGRAPHY.pageTitle, { color: colors.textPrimary, flex: 1 }]}>Categories</Text>
          <Pressable
            onPress={() => {
              haptics.selection();
              close();
              router.push('/settings/categories');
            }}
            accessibilityRole="button"
            accessibilityLabel="Manage categories"
            style={[styles.manageBtn, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
          >
            <SlidersHorizontal size={14} color={colors.textSecondary} strokeWidth={2} />
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
              Manage
            </Text>
          </Pressable>
        </View>

        <View style={[styles.search, { borderColor: colors.border }]}>
          <Search size={18} color={colors.textSecondary} />
          <TextInput
            accessibilityLabel="Search categories"
            placeholder="Search categories"
            placeholderTextColor={colors.textTertiary}
            value={query}
            onChangeText={setQuery}
            style={[TYPOGRAPHY.body, { color: colors.textPrimary, flex: 1 }]}
          />
        </View>

        <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {allowNone && !search ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: selectedId === null }}
              onPress={() => {
                haptics.selection();
                setQuery('');
                onSelectNone?.();
                onClose();
              }}
              style={({ pressed }) => [
                styles.row,
                selectedId === null && { backgroundColor: colors.accentSoft },
                pressed && { backgroundColor: colors.surfacePressed },
              ]}
            >
              <View style={[styles.noneBadge, { backgroundColor: colors.surfaceSubtle }]}>
                <Layers size={17} color={colors.textSecondary} strokeWidth={1.8} />
              </View>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, flex: 1 }]}>
                {noneLabel}
              </Text>
              {selectedId === null && <Check size={19} color={colors.accent} strokeWidth={2.2} />}
            </Pressable>
          ) : null}

          {!search && frequent.length > 0 && (
            <>
              <Text style={[TYPOGRAPHY.headline, styles.section, { color: colors.textPrimary }]}>
                Most frequent
              </Text>
              {rows(frequent)}
            </>
          )}

          <Text style={[TYPOGRAPHY.headline, styles.section, { color: colors.textPrimary }]}>
            {search ? 'Search results' : 'All categories'}
          </Text>
          {rows(all)}
          {all.length === 0 && (
            <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>No categories found.</Text>
          )}
        </KeyboardAwareScrollView>
      </SafeAreaView>
    </Modal>
  );
}

export interface CategorySelectFieldProps {
  label?: string;
  kind?: CategoryKind | 'all';
  selectedId: string | null;
  excludeId?: string | null;
  onSelect: (id: string | null) => void;
  allowNone?: boolean;
  noneLabel?: string;
  placeholder?: string;
}

/**
 * Unified category selector trigger row + modal picker used across
 * Add Transaction, Edit Transaction, Budgets, Recurring Rules, and Category Manager.
 */
export function CategorySelectField({
  label = 'Category',
  kind = 'all',
  selectedId,
  excludeId = null,
  onSelect,
  allowNone = false,
  noneLabel = 'Overall Budget',
  placeholder = 'Choose category',
}: CategorySelectFieldProps) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const allCategories = useVisibleCategories(kind);
  const categories = useMemo(
    () => (excludeId ? allCategories.filter((c) => c.id !== excludeId) : allCategories),
    [allCategories, excludeId],
  );
  const selected = categories.find((c) => c.id === selectedId) ?? null;

  return (
    <View style={{ gap: 6 }}>
      {label ? (
        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
          {label}
        </Text>
      ) : null}
      <Pressable
        onPress={() => {
          haptics.selection();
          setOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Select ${label.toLowerCase()}`}
        style={[
          styles.selectRow,
          { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
        ]}
      >
        {selected ? (
          <IconBadge
            name={selected.icon}
            size={34}
            iconSize={16}
            color={selected.color}
            backgroundColor={`${selected.color}1F`}
          />
        ) : (
          <View style={[styles.noneBadge, { backgroundColor: colors.surface }]}>
            <Layers size={16} color={colors.textSecondary} strokeWidth={1.8} />
          </View>
        )}
        <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, flex: 1 }]} numberOfLines={1}>
          {selected ? selected.name : allowNone ? noneLabel : placeholder}
        </Text>
        <ChevronRight size={17} color={colors.textTertiary} strokeWidth={2} />
      </Pressable>

      <CategoryPicker
        visible={open}
        categories={categories}
        kind={kind}
        selectedId={selectedId}
        excludeId={excludeId}
        allowNone={allowNone}
        noneLabel={noneLabel}
        onClose={() => setOpen(false)}
        onSelect={(id) => {
          onSelect(id);
          setOpen(false);
        }}
        onSelectNone={() => {
          onSelect(null);
          setOpen(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  manageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  search: {
    marginHorizontal: 20,
    borderWidth: 1,
    borderRadius: 24,
    minHeight: 48,
    gap: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
  },
  content: { padding: 20 },
  section: { marginBottom: 8, marginTop: 12 },
  row: {
    minHeight: 52,
    paddingHorizontal: 8,
    alignItems: 'center',
    flexDirection: 'row',
    gap: 14,
    borderRadius: 12,
  },
  noneBadge: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
